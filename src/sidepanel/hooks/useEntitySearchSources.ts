/**
 * @module sidepanel/hooks/useEntitySearchSources
 * @description The searchers and fetchers {@link module:sidepanel/hooks/useJumpResolver}
 * runs on — built once, in one place, for every surface that resolves an entity.
 *
 * {@link UseEntitySearchSourcesOptions.kinds} is an allow-list: each surface states
 * what it searches, so adding a kind for the launchpad does not silently widen the Home
 * jump bar's fan-out.
 *
 * Rules and apps are matched locally against the org snapshot at zero requests. Apps
 * fall back to Okta's `q=` search while their collection's walk is unfinished, because
 * a partial snapshot must never read as an absence. Users are never in the snapshot, so
 * a user search is always live. Policies walk the whole `ACCESS_POLICY` list once,
 * behind the Policies tab's cache key.
 *
 * `searchers` is memoized because `useJumpResolver` depends on its identity. **Callers
 * must pass a module-level constant for `kinds`**; an inline array literal defeats the
 * memo and turns one search per settle into one per render. `fetchers` needs no such
 * guarantee — it is only reached from `submit`, an event handler.
 */
import { useMemo, useState } from 'react';
import { useEntityNavigation } from '../contexts/NavigationContext';
import { navigationTarget } from '../components/home/jumpDestinations';
import { fetchPolicyList, PolicyReadForbiddenError } from './usePoliciesData';
import { filterPolicies } from '../components/policies/policyFilters';
import type { JumpKind, JumpResult } from './useJumpResolver';
import { ruleSearchSecondary, type OrgEntityIndex } from './useOrgEntityIndex';
import type { GroupRuleStatus } from '../../shared/types';
import type { OktaIdKind } from '../../shared/utils/oktaId';
import type { OktaPolicyType, PolicyListResult } from './useOktaApi/policyOperations';
import { OktaRequestError } from '../../shared/scheduler/requestResult';

/**
 * The slice of {@link module:sidepanel/hooks/useOktaApi} this hook reads. Declared
 * structurally so a test can pass eight functions instead of the whole client.
 */
export interface EntitySearchApi {
  /** Type-ahead group search (`q=`). */
  searchGroups: (
    query: string,
  ) => Promise<Array<{ id: string; name: string; description?: string }>>;
  /** Type-ahead user search (`q=`). */
  searchUsers: (query: string) => Promise<
    Array<{
      id: string;
      firstName?: string;
      lastName?: string;
      login: string;
      email?: string;
    }>
  >;
  /**
   * Type-ahead app search (`q=`), used only when the snapshot cannot answer. `name` is
   * the app *type* key, not the label — the Admin Console route is
   * `/admin/app/{name}/instance/{id}`.
   */
  searchApps: (query: string) => Promise<Array<{ id: string; label: string; name?: string }>>;
  /**
   * Whole-list policy walk; `/api/v1/policies` has no name search of its own.
   * Three-valued: an org with no policies and a role that may not read them are
   * different answers, even though this source acts on both the same way.
   */
  listPolicies: (type?: OktaPolicyType) => Promise<PolicyListResult>;
  /** By-id group lookup, for a snapshot miss. */
  getGroupById: (id: string) => Promise<{ id: string; name: string; description?: string } | null>;
  /** By-id user lookup; users are never in the snapshot, so this always runs. */
  getUserById: (id: string) => Promise<{
    id: string;
    firstName?: string;
    lastName?: string;
    login: string;
    email?: string;
  } | null>;
  /** By-id app lookup, whose four-way result separates "no such app" from "no answer". */
  getAppById: (
    id: string,
  ) => Promise<
    | { kind: 'found'; app: { id: string; label?: string; name?: string } }
    | { kind: 'missing' }
    | { kind: 'session-expired' }
    | { kind: 'failed'; status: number }
  >;
  /**
   * By-id rule lookup. `status` is required and typed to the union: the one supplier
   * parses the response with `oktaGroupRuleSchema`, so the row's label can be decided
   * by an exhaustive switch with no "unknown status" arm (D-085).
   */
  getRawGroupRule: (
    id: string,
  ) => Promise<{ id: string; name?: string; status: GroupRuleStatus } | null>;
}

/** Options for {@link useEntitySearchSources}. */
export interface UseEntitySearchSourcesOptions {
  /** The Okta client slice. See {@link EntitySearchApi}. */
  api: EntitySearchApi;
  /** The local org snapshot index — the zero-request half of every answer. */
  index: OrgEntityIndex;
  /**
   * Which kinds this surface searches. **Must be a module-level constant**, or
   * the `searchers` memo is defeated — see the module header.
   */
  kinds: ReadonlyArray<JumpKind>;
  /** The connected org, which scopes the cached policy list. */
  oktaOrigin?: string | null;
}

/**
 * A source that contributed no rows because Okta refused it or the read did not
 * complete. Typed — `outcome` is the evidence, so no surface reads a sentence to
 * decide anything. A source that answered (even with nothing) has no note.
 */
export interface SearchSourceNote {
  /** Which source this is about. */
  readonly source: 'policy';
  /** `forbidden`: the signed-in role may not read it. `failed`: the read did not complete. */
  readonly outcome: 'forbidden' | 'failed';
}

/** What {@link useEntitySearchSources} returns. */
export interface EntitySearchSources {
  /** Name searchers, keyed by kind. Ready to hand to `useJumpResolver`. */
  searchers: Partial<Record<JumpKind, (query: string) => Promise<JumpResult[]>>>;
  /** By-id fetchers, keyed by kind, for a snapshot miss. */
  fetchers: Partial<Record<OktaIdKind, (id: string) => Promise<JumpResult | null>>>;
  /**
   * One note per source whose latest read was refused or failed; empty when every
   * source that has run answered. Updated as a side effect of a search settling.
   */
  sourceNotes: ReadonlyArray<QueriedSourceNote>;
}

/**
 * A {@link SearchSourceNote} tagged with the query whose search produced it, so a
 * surface shows it only beside that query's answer and never beside a later one.
 */
export interface QueriedSourceNote extends SearchSourceNote {
  /** The query the source was searched for. */
  readonly query: string;
}

/** The latest policy read, as a three-valued fact rather than a message, and its query. */
interface PolicyRead {
  readonly outcome: 'listed' | 'forbidden' | 'failed';
  readonly query: string;
}

const NO_NOTES: ReadonlyArray<QueriedSourceNote> = [];

/**
 * Most policy rows one search returns. Matches the live `q=` searches' cap, applied by
 * hand because the filtering is local.
 */
const POLICY_RESULT_LIMIT = 20;

/** A user's display name, falling back to the login rather than to blank. */
function userName(user: { firstName?: string; lastName?: string; login: string }): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || user.login;
}

/**
 * Build the searchers and fetchers for one entity-resolving surface.
 *
 * @example
 * ```ts
 * // Module scope — an inline literal here would defeat the memo.
 * const HOME_JUMP_KINDS = ['group', 'user'] as const;
 *
 * const { searchers, fetchers } = useEntitySearchSources({ api, index, kinds: HOME_JUMP_KINDS });
 * ```
 */
export function useEntitySearchSources({
  api,
  index,
  kinds,
  oktaOrigin,
}: UseEntitySearchSourcesOptions): EntitySearchSources {
  const nav = useEntityNavigation();
  const { searchGroups, searchUsers, searchApps, listPolicies } = api;
  const { getGroupById, getUserById, getAppById, getRawGroupRule } = api;
  const { searchByName, isAuthoritative } = index;
  const [policyRead, setPolicyRead] = useState<PolicyRead | null>(null);

  const searchers = useMemo(() => {
    const built: Partial<Record<JumpKind, (query: string) => Promise<JumpResult[]>>> = {};

    // Both gates, ANDed: the surface has to want the kind, and the build has to be
    // able to open it. A row that cannot be pressed is a row that only refuses.
    const wants = (kind: JumpKind) =>
      kinds.includes(kind) && nav.canNavigateTo(navigationTarget(kind));

    if (wants('group')) {
      built.group = async (query) =>
        (await searchGroups(query)).map((group) => ({
          kind: 'group' as const,
          id: group.id,
          name: group.name,
          secondary: group.description || undefined,
        }));
    }

    if (wants('user')) {
      built.user = async (query) =>
        (await searchUsers(query)).map((user) => ({
          kind: 'user' as const,
          id: user.id,
          name: userName(user),
          secondary: user.email || user.login,
        }));
    }

    if (wants('rule')) {
      // Zero requests, always: there is no rule-name endpoint on Okta, and the
      // whole rules collection is in the snapshot anyway.
      built.rule = async (query) => searchByName('rule', query);
    }

    if (wants('app')) {
      built.app = async (query) => {
        const local = searchByName('app', query);
        // A finished walk is the whole app inventory; an unfinished one cannot be
        // trusted to be missing nothing, so it is topped up rather than published.
        if (isAuthoritative('app')) return local;
        const seen = new Set(local.map((row) => row.id));
        const live = (await searchApps(query))
          .filter((app) => !seen.has(app.id))
          .map((app) => ({ kind: 'app' as const, id: app.id, name: app.label, appName: app.name }));
        return [...local, ...live];
      };
    }

    if (wants('policy')) {
      built.policy = async (query) => {
        // `/api/v1/policies` takes no `q=`, so searching a policy name means holding
        // the list. Read through the Policies tab's cache key so the walk is paid
        // once a session; the shared fetcher coalesces two surfaces asking at once.
        // A refusal or a failure means this source contributes no rows, and no
        // fake row stands in for it: the outcome is recorded as a typed fact for
        // the surface to name beneath its results. `fetchPolicyList` throws rather
        // than caching either, so the Policies tab still gets to name it too.
        let policies: Awaited<ReturnType<typeof fetchPolicyList>> = [];
        try {
          policies = await fetchPolicyList(listPolicies, oktaOrigin);
          setPolicyRead({ outcome: 'listed', query });
        } catch (err) {
          setPolicyRead({
            outcome: err instanceof PolicyReadForbiddenError ? 'forbidden' : 'failed',
            query,
          });
        }
        return filterPolicies(policies, query)
          .slice(0, POLICY_RESULT_LIMIT)
          .map((policy) => ({
            kind: 'policy' as const,
            id: policy.id,
            name: policy.name || policy.id,
            secondary: policy.description || undefined,
          }));
      };
    }

    return built;
  }, [
    kinds,
    nav,
    searchGroups,
    searchUsers,
    searchApps,
    listPolicies,
    oktaOrigin,
    searchByName,
    isAuthoritative,
  ]);

  const sourceNotes = useMemo<ReadonlyArray<QueriedSourceNote>>(
    () =>
      policyRead === null || policyRead.outcome === 'listed'
        ? NO_NOTES
        : [{ source: 'policy', outcome: policyRead.outcome, query: policyRead.query }],
    [policyRead],
  );

  // Needs no memoization — only ever reached from `submit`, an event handler.
  const fetchers: Partial<Record<OktaIdKind, (id: string) => Promise<JumpResult | null>>> = {
    group: async (id) => {
      const group = await getGroupById(id);
      return group
        ? {
            kind: 'group',
            id: group.id,
            name: group.name,
            secondary: group.description || undefined,
          }
        : null;
    },
    user: async (id) => {
      const user = await getUserById(id);
      return user
        ? { kind: 'user', id: user.id, name: userName(user), secondary: user.email || user.login }
        : null;
    },
    // The only fetcher that tells "Okta says no such app" apart from "we never got an
    // answer" (`AppLookup`, D-007a). `null` is an authoritative absence, so only a real
    // 404 returns it; a throttled or unauthenticated lookup throws instead.
    app: async (id) => {
      const lookup = await getAppById(id);
      switch (lookup.kind) {
        case 'found':
          return {
            kind: 'app',
            id: lookup.app.id,
            name: lookup.app.label || lookup.app.name || lookup.app.id,
            appName: lookup.app.name,
          };
        case 'missing':
          return null;
        case 'session-expired':
          // Typed, so the search reads `session-expired` and leaves the sentence to
          // the connection banner.
          throw new OktaRequestError(401, 'App lookup: session expired');
        case 'failed':
          // Not "could not reach Okta": this arm also covers 403 and 429, where Okta
          // answered. Say only what is true of every arm — the lookup did not complete.
          throw new Error('Could not look that app up. Try again.');
      }
    },
    rule: async (id) => {
      const rule = await getRawGroupRule(id);
      return rule
        ? {
            kind: 'rule',
            id: rule.id,
            name: rule.name || rule.id,
            // Exhaustive over the status union, so an INVALID rule reads *Broken*
            // rather than defaulting into *Active* (D-085).
            secondary: ruleSearchSecondary(rule.status),
          }
        : null;
    },
  };

  return { searchers, fetchers, sourceNotes };
}
