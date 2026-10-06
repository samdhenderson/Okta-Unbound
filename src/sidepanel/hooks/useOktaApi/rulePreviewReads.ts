/**
 * @module hooks/useOktaApi/rulePreviewReads
 * @description The reads the rule builder's preview makes, run as **one**
 * tracked, cancellable operation (`coreApi.runOperation`), one leg per walk —
 * two operations when the condition names groups by name, because which
 * rosters to walk is only known once the group searches return:
 *
 * - **`group-search`** — `GET /api/v1/groups?search=` walked whole, one leg per
 *   name-based group argument (`candidateSearch.groupNameQueryOf`). Run first;
 *   every group it finds gets a roster leg in the second operation. A row whose
 *   id is not a group id is dropped and the search reported incomplete, since a
 *   group whose members cannot be read could hold a match. A search that finds
 *   more than {@link MAX_GROUPS_PER_NAME_SEARCH} groups is stopped there and
 *   none of their rosters is read: it is reported `overCap`, and incomplete.
 * - **`search`** — `GET /api/v1/users?search=` walked whole, when the candidate
 *   set is a search. The expression arrives unencoded (`candidateSearch`) and is
 *   URL-encoded here, once.
 * - **`roster`** — `GET /api/v1/groups/{id}/users?expand=group-rules`, one leg
 *   per distinct group the preview needs: the condition's referenced groups and
 *   every group a group search found (the candidates, or the evaluator's group
 *   context — a roster row is a full user, so it serves as a candidate with no
 *   second read), the rule's target groups
 *   (current members, with Okta's rule credit in the embed), and its excluded
 *   groups. A group several roles need is walked once.
 * - **`rules`** — the org's rules through `loadOrgRules`, which the snapshot or
 *   a held read usually answers for free.
 *
 * Every row is validated at this boundary (`oktaUserSchema` for search rows,
 * `memberWithGroupRulesSchema` for roster rows, `oktaGroupSchema` for group
 * search rows). A row that fails validation is
 * dropped by `parseOktaList` and the walk is reported **incomplete** — a row
 * dropped could have been a match, so a count over the rest is a page, not a
 * total. A walk that fails or is stopped is incomplete too; nothing here throws.
 *
 * Logging carries leg kinds, group ids and outcome codes only: never a search
 * expression, never a user, never a group name. Both search legs' pages are
 * scheduled with `logQuery: false`, so the persisted request log records them
 * by path alone.
 */
import { MAX_GROUPS_PER_NAME_SEARCH } from '../../../shared/rules/builder/preview/previewInputs';
import type { z } from 'zod';
import { oktaGroupSchema, oktaUserSchema } from '../../../shared/schemas/okta';
import type { FormattedRule, OktaUser } from '../../../shared/types';
import { fetchAllPages, OKTA_PAGE_SIZE } from '../../../shared/utils/oktaPagination';
import {
  GROUP_RULES_EXPAND,
  memberWithGroupRulesSchema,
  type MemberWithGroupRules,
} from '../../../shared/membership/memberRuleAttribution';
import { createLogger } from '../../../shared/utils/logger';
import { oktaIdKind } from '../../../shared/utils/oktaId';
import { loadOrgRules } from '../fetchGroupRulesRequest';
import type { CoreApi } from './core';

const log = createLogger('rulePreviewReads');

/** The operation's name in the activity bar, reused as every request's `reason`. */
export const RULE_PREVIEW_OPERATION = 'Preview a group rule';

/** The scheduler-routed slice the preview reads through. Structural, so a test fakes it. */
export interface RulePreviewTransport {
  /** One scheduled request. */
  makeApiRequest: CoreApi['makeApiRequest'];
  /** Many reads as one tracked, cancellable operation. */
  runOperation: CoreApi['runOperation'];
}

/** What the preview needs read. */
export interface RulePreviewReadPlan {
  /** The unencoded `search=` expression, when the candidates are a search. */
  readonly search: string | null;
  /** Every distinct group whose roster is needed, in any role. */
  readonly rosterGroupIds: readonly string[];
  /**
   * Unencoded group `search=` expressions for the condition's name-based group
   * arguments. Every group each one finds gets a roster leg too.
   */
  readonly groupNameSearches?: readonly string[];
}

/** A group a group search found: its id, and its name exactly as Okta returned it. */
export interface FoundGroup {
  readonly id: string;
  /** Tenant data: never log. */
  readonly name: string;
}

/** One walk's rows, and whether they are every row. */
export interface WalkResult<T> {
  /** The validated rows that arrived. **PII:** never log. */
  readonly rows: readonly T[];
  /** Every page arrived and every row validated. */
  readonly complete: boolean;
}

/** A group search walk: the groups found, and whether it passed the cap. */
export interface GroupSearchResult extends WalkResult<FoundGroup> {
  /**
   * More than {@link MAX_GROUPS_PER_NAME_SEARCH} groups matched. `rows` is then
   * empty and `complete` is `false`: none of the groups' members is read.
   */
  readonly overCap: boolean;
}

/** Everything {@link readRulePreviewInputs} read. */
export interface RulePreviewReads {
  /** The search walk; `null` when the plan had no search. */
  readonly search: WalkResult<OktaUser> | null;
  /** Each group search walk, by its expression. A search whose leg never ran is absent. */
  readonly groupSearches: ReadonlyMap<string, GroupSearchResult>;
  /** Each roster walk, by group id. A group whose leg never ran is absent. */
  readonly rosters: ReadonlyMap<string, WalkResult<MemberWithGroupRules>>;
  /** The org's rules, or `null` when they could not be read. */
  readonly rules: readonly FormattedRule[] | null;
  /** Whether the operation was cancelled before every leg ran. */
  readonly cancelled: boolean;
}

/** How far the reads have got. */
export interface RulePreviewReadProgress {
  /** Legs finished. */
  readonly legsDone: number;
  /** Legs in the operation. */
  readonly legsTotal: number;
  /** Candidate and roster rows read so far, across every walk. */
  readonly rowsRead: number;
}

/** Hooks into a run. */
export interface RulePreviewReadHooks {
  /** The connected org, scoping the rules read. */
  readonly oktaOrigin: string | null | undefined;
  /** Called as rows land and legs finish. */
  readonly onProgress?: (progress: RulePreviewReadProgress) => void;
  /** Polled before every page: `true` stops each walk where it stands. */
  readonly shouldStop?: () => boolean;
}

/** One leg of the operation. */
type Leg =
  | { readonly kind: 'group-search'; readonly search: string }
  | { readonly kind: 'search'; readonly search: string }
  | { readonly kind: 'roster'; readonly groupId: string }
  | { readonly kind: 'rules' };

/** Thrown from inside a walk when the caller asked it to stop. Never escapes. */
class WalkStopped extends Error {}

/** Thrown from inside a walk that passed its row cap. Never escapes. */
class WalkCapped extends Error {}

/** A walk's result, and whether it stopped at its row cap. */
interface CappableWalk<T> extends WalkResult<T> {
  readonly capped: boolean;
}

/**
 * Walk one paginated list, counting raw rows against validated ones.
 *
 * @returns The rows that arrived and validated; `complete` only when every page
 *   arrived and no row was dropped.
 */
async function walk<T>(
  api: RulePreviewTransport,
  firstPage: string,
  options: {
    schema: z.ZodType<T, z.ZodTypeDef, unknown>;
    context: string;
    preserveParams?: string[];
    /** `false` logs every page by its path alone (`MakeApiRequestOptions.logQuery`). */
    logQuery?: false;
    planId: string | undefined;
    shouldStop?: () => boolean;
    /** Stop before the next page once more rows than this have arrived. */
    maxRows?: number;
    onRows: (n: number) => void;
  },
): Promise<CappableWalk<T>> {
  const rows: T[] = [];
  let raw = 0;
  try {
    await fetchAllPages<T>(
      async (url) => {
        if (options.shouldStop?.()) throw new WalkStopped();
        if (options.maxRows !== undefined && rows.length > options.maxRows) throw new WalkCapped();
        const response = await api.makeApiRequest(url, {
          reason: RULE_PREVIEW_OPERATION,
          planId: options.planId,
          // On every page: Okta's next links echo the search value.
          logQuery: options.logQuery,
        });
        if (response.success && Array.isArray(response.data)) raw += response.data.length;
        return response;
      },
      firstPage,
      {
        schema: options.schema,
        context: options.context,
        preserveParams: options.preserveParams,
        onPage: (page) => {
          rows.push(...page);
          options.onRows(page.length);
        },
      },
    );
  } catch (error: unknown) {
    if (error instanceof WalkCapped) {
      log.warn('Rule preview walk passed its cap', {
        code: 'walk_capped',
        context: options.context,
      });
      return { rows, complete: false, capped: true };
    }
    log.warn('Rule preview walk did not finish', {
      code: error instanceof WalkStopped ? 'walk_stopped' : 'walk_failed',
      context: options.context,
    });
    return { rows, complete: false, capped: false };
  }
  if (raw !== rows.length) {
    log.warn('Rule preview walk dropped rows', {
      code: 'rows_dropped',
      context: options.context,
      dropped: raw - rows.length,
    });
  }
  return { rows, complete: raw === rows.length, capped: false };
}

/**
 * The first page of the user search for an unencoded expression.
 *
 * @param search - The expression from `candidateSearch`, unencoded.
 */
export function userSearchUrl(search: string): string {
  return `/api/v1/users?search=${encodeURIComponent(search)}&limit=${OKTA_PAGE_SIZE}`;
}

/**
 * The first page of a group search for an unencoded expression.
 *
 * @param search - A `GroupNameQuery.search`, unencoded.
 */
export function groupSearchUrl(search: string): string {
  return `/api/v1/groups?search=${encodeURIComponent(search)}&limit=${OKTA_PAGE_SIZE}`;
}

/**
 * Whether a string is a group id the preview may put in a request path: a
 * group id exactly as written, with no surrounding space. The one check every
 * roster path passes, here and in `rulePreviewAssembly`.
 *
 * @param id - A candidate id. Untrusted.
 */
export const isPathableGroupId = (id: string): boolean =>
  id === id.trim() && oktaIdKind(id) === 'group';

/**
 * The first page of a group's roster, with Okta's per-member rule credit embedded.
 *
 * @param groupId - The group.
 */
export function groupRosterUrl(groupId: string): string {
  return `/api/v1/groups/${encodeURIComponent(groupId)}/users?limit=${OKTA_PAGE_SIZE}&expand=${GROUP_RULES_EXPAND}`;
}

/**
 * Run every read the preview needs: the group searches first, when there are
 * any, then everything else as one operation.
 *
 * @param api - The scheduler-routed slice.
 * @param plan - What to read.
 * @param hooks - Origin, progress, and the stop poll.
 * @returns Every walk's rows and completeness, and the rules. Never throws.
 */
export async function readRulePreviewInputs(
  api: RulePreviewTransport,
  plan: RulePreviewReadPlan,
  hooks: RulePreviewReadHooks,
): Promise<RulePreviewReads> {
  const searchLegs: Leg[] = [...new Set(plan.groupNameSearches ?? [])].map(
    (search) => ({ kind: 'group-search', search }) as const,
  );

  let search: WalkResult<OktaUser> | null = null;
  const groupSearches = new Map<string, GroupSearchResult>();
  const rosterGroupIds = plan.rosterGroupIds.filter(isPathableGroupId);
  const rosters = new Map<string, WalkResult<MemberWithGroupRules>>();
  let rules: readonly FormattedRule[] | null = null;
  let rowsRead = 0;
  let legsDone = 0;
  // The second operation's size is known once the group searches return.
  let legsTotal = searchLegs.length + (plan.search === null ? 0 : 1) + rosterGroupIds.length + 1;
  const report = () => hooks.onProgress?.({ legsDone, legsTotal, rowsRead });
  const onRows = (n: number) => {
    rowsRead += n;
    report();
  };

  const runLeg = async (leg: Leg, planId: string | undefined): Promise<void> => {
    // Asked to stop: no leg starts, the rules read included (it polls nothing itself).
    if (hooks.shouldStop?.()) return;
    if (leg.kind === 'group-search') {
      const found = await walk(api, groupSearchUrl(leg.search), {
        schema: oktaGroupSchema,
        context: 'GET /api/v1/groups?search=',
        // The expression carries admin-typed group names: log the path only.
        logQuery: false,
        planId,
        shouldStop: hooks.shouldStop,
        maxRows: MAX_GROUPS_PER_NAME_SEARCH,
        onRows,
      });
      if (found.capped || found.rows.length > MAX_GROUPS_PER_NAME_SEARCH) {
        // No found group is handed on, so none of their rosters is walked.
        groupSearches.set(leg.search, { rows: [], complete: false, overCap: true });
      } else {
        const groups = found.rows.filter((group) => isPathableGroupId(group.id));
        if (groups.length !== found.rows.length) {
          log.warn('Rule preview group search returned an unusable id', {
            code: 'group_id_invalid',
          });
        }
        groupSearches.set(leg.search, {
          rows: groups.map((group) => ({ id: group.id, name: group.profile.name })),
          complete: found.complete && groups.length === found.rows.length,
          overCap: false,
        });
      }
    } else if (leg.kind === 'search') {
      search = await walk<OktaUser>(api, userSearchUrl(leg.search), {
        schema: oktaUserSchema,
        context: 'GET /api/v1/users?search=',
        // The expression carries admin-typed values the request log's
        // redaction cannot see through: log the path, withhold the query.
        logQuery: false,
        planId,
        shouldStop: hooks.shouldStop,
        onRows,
      });
    } else if (leg.kind === 'roster') {
      rosters.set(
        leg.groupId,
        await walk<MemberWithGroupRules>(api, groupRosterUrl(leg.groupId), {
          schema: memberWithGroupRulesSchema,
          context: 'GET /api/v1/groups/{id}/users?expand=group-rules',
          // Okta does not echo the private `expand` into its next link.
          preserveParams: ['expand'],
          planId,
          shouldStop: hooks.shouldStop,
          onRows,
        }),
      );
    } else {
      try {
        rules = (await loadOrgRules(api.makeApiRequest, hooks.oktaOrigin)).rules;
      } catch {
        // A code, never the error's message: that can echo response text.
        log.warn('Rule preview could not read the org rules', { code: 'rules_failed' });
      }
    }
    legsDone += 1;
    report();
  };

  const message = (p: { completed: number; total: number }) =>
    `Previewing the rule (${p.completed}/${p.total})`;

  if (searchLegs.length > 0) {
    const first = await api.runOperation(
      RULE_PREVIEW_OPERATION,
      searchLegs,
      async (leg, _index, planId) => runLeg(leg, planId),
      { message },
    );
    // Stopped between the two operations: the second one never starts.
    if (first.cancelled || hooks.shouldStop?.()) {
      return { search: null, groupSearches, rosters, rules: null, cancelled: true };
    }
  }

  const found = [...groupSearches.values()].flatMap((result) => result.rows.map((g) => g.id));
  const legs: Leg[] = [
    ...(plan.search === null ? [] : [{ kind: 'search', search: plan.search } as const]),
    ...[...new Set([...rosterGroupIds, ...found])].map(
      (groupId) => ({ kind: 'roster', groupId }) as const,
    ),
    { kind: 'rules' },
  ];
  legsTotal = searchLegs.length + legs.length;

  const outcome = await api.runOperation(
    RULE_PREVIEW_OPERATION,
    legs,
    async (leg, _index, planId) => runLeg(leg, planId),
    { message },
  );

  // Re-read through typed locals: the closures above assigned these.
  return {
    search: search as WalkResult<OktaUser> | null,
    groupSearches,
    rosters,
    rules: rules as readonly FormattedRule[] | null,
    cancelled: outcome.cancelled,
  };
}
