/**
 * @module sidepanel/hooks/useUserMemberships
 * @description Loads a user's groups and classifies each membership as DIRECT or RULE_BASED.
 *
 * Okta's API does not report how a user landed in a group, so this module infers
 * it heuristically via `shared/utils/membershipAnalysis` (APP_GROUP → rule,
 * rule-exclusion → direct, matching active rules → rule, otherwise direct).
 * Group rules come from the panel's one org-rules source
 * (`fetchGroupRulesRequest.loadOrgRules`): the background-owned org snapshot's
 * `rules` collection when it can answer, otherwise one shared walk.
 *
 * This is the heuristic-only attribution path. `GET /api/v1/users/{id}/groups`
 * carries no attribution embed, so every answer here is client-evaluated and is
 * labelled as such by the `attribution` each membership carries. The group view
 * answers the same question authoritatively from Okta's own
 * `_embedded['group-rules']`; where the two differ, the difference is provenance.
 *
 * The rule inventory is load-bearing: classifying against an empty or partial rule
 * list makes every group look untargeted, which the heuristic reports as `DIRECT` /
 * `attribution: 'exact'` — a confident "added by hand" invented out of a failed
 * fetch. So a failed inventory is not degraded into an analysis; the load reports
 * `unclassifiedMemberships` and the degraded result is dropped from the cache.
 * Callers get the same inventory as {@link UseUserMembershipsReturn.rules}, a
 * {@link RuleInventoryState} keeping obtained, could-not-obtain and
 * not-resolved-yet apart.
 *
 * The inventory is joined at read time from the snapshot's raw rows through
 * `formatSnapshotRules` — `detectConflicts` once, then `formatRuleForDisplay` per
 * row — rather than cached, because a cached join is one more thing to invalidate
 * (D-029b).
 */

import { useState, useCallback, useRef } from 'react';
import type {
  OktaUser,
  GroupMembership,
  OktaGroup,
  OktaGroupRule,
  FormattedRule,
} from '../../shared/types';
import { formatSnapshotRules } from '../../shared/rules/snapshotRules';
import { orgSnapshotStore } from '../../shared/snapshot/orgSnapshotStore';
import { getOrFetch, peek, setEntry, invalidate } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import { analyzeMemberships, unclassifiedMemberships } from '../../shared/utils/membershipAnalysis';
import { groupContextOfGroups } from '../../shared/membership/groupContext';
import { createLogger } from '../../shared/utils/logger';
import { failedRequestError, readFailureOf, type ReadFailure } from '../../shared/readFailure';
import { oktaGroupSchema, OktaResponseShapeError, parseOktaList } from '../../shared/schemas/okta';
import { useOktaApi } from './useOktaApi';
import { getUserGroupsRequest } from './getUserGroupsRequest';
import { loadOrgRules, snapshotRulesCurrent } from './fetchGroupRulesRequest';

const log = createLogger('useUserMemberships');

/**
 * What is known about the org's group-rule inventory. Three answers that must never
 * collapse into two:
 *
 * - `unresolved` — no attempt has completed yet. Nothing may be concluded and
 *   nothing reported; a consumer renders it as "not computed", never as a finding.
 * - `available` — the inventory was obtained. `rules` may legitimately be empty,
 *   meaning the org genuinely has no rules.
 * - `unavailable` — an attempt completed and failed. A real, reportable answer.
 */
export type RuleInventoryState =
  | { readonly status: 'unresolved' }
  | { readonly status: 'available'; readonly rules: FormattedRule[] }
  | { readonly status: 'unavailable' };

/** Options for {@link useUserMemberships}. */
interface UseUserMembershipsOptions {
  /** Tab whose content script fetches groups/rules; loading errors when undefined. */
  targetTabId: number | undefined;
  /**
   * Connected org origin — what the org snapshot's `rules` collection and the
   * shared org-rules walk are scoped by. `null`/`undefined` reads nothing rather
   * than another org's rules, and the inventory falls back to an unshared walk.
   */
  oktaOrigin?: string | null;
  /**
   * Notified whenever the load error changes — `null` on start/success, the
   * message on failure. Lets an orchestrator mirror this into a single merged
   * error channel it owns (last-write-wins). Optional; consumers that read the
   * returned `error` directly can omit it.
   */
  onError?: (message: string | null) => void;
  /** Notified when a load starts (`true`) and settles (`false`). Optional. */
  onLoadingChange?: (loading: boolean) => void;
}

/** Return shape of {@link useUserMemberships}. */
interface UseUserMembershipsReturn {
  /**
   * The user's analyzed memberships, or `undefined` when nobody has read them —
   * before the first load, after `clearMemberships`, and after a load that
   * failed.
   *
   * The distinction is the same one {@link UseUserMembershipsReturn.rules} makes
   * one field down, and for the same reason: `[]` is the claim *this user is in
   * no groups*, which a failed read cannot support. Every `isMemberOf*` clause in
   * the rule evaluator resolves confidently `false` against an empty list, so a
   * consumer handed `[]` for a list that was never fetched asserts remedies
   * ("add them to Engineering") from evidence it does not have.
   */
  memberships: GroupMembership[] | undefined;
  isLoading: boolean;
  error: string | null;
  /**
   * Why the last load failed, as a reason code, or `null`. What a surface renders:
   * `error` can hold Okta's own text and is kept for the `onError` channel only.
   */
  failure: ReadFailure | null;
  /**
   * The org-wide group-rule inventory this hook classifies against, re-exported so
   * callers answering "why does this user not have that group" ask the same
   * question of the same rules.
   *
   * Resolved on every load path and shared through {@link cacheKeys.ruleInventory}, so
   * it costs at most one fetch per cache TTL across all users. It resolves after
   * the memberships land, so it can legitimately read `unresolved` on the render
   * that first shows them.
   *
   * Consumers must keep `available`-with-`[]` distinct from `unavailable`: reading
   * an empty inventory as "we could not tell" (or `?? []` for the reverse) is the
   * confident wrong answer this hook exists to avoid. It survives
   * `clearMemberships` and a change of user, because it is org-wide.
   */
  rules: RuleInventoryState;
  /**
   * (Re)load a user's analyzed memberships. A fresh cached analysis is served
   * instantly; pass `{ force: true }` after a mutation (e.g. add-to-group) to
   * bypass the cache and refetch.
   */
  loadMemberships: (user: OktaUser, options?: { force?: boolean }) => Promise<void>;
  clearMemberships: () => void;
}

/**
 * Load a user's group memberships and classify each as DIRECT or RULE_BASED,
 * deriving the org rule inventory from the snapshot and listing rules only when the
 * snapshot has no completed walk for the connected org.
 *
 * @param options - See `UseUserMembershipsOptions`.
 * @returns `memberships` (each annotated with its inferred type, or `undefined`
 *   when they have not been read), `isLoading`,
 *   `error`, `rules` (the org rule inventory as a three-state
 *   {@link RuleInventoryState} — not yet resolved, obtained, or could-not-obtain),
 *   `loadMemberships(user)` to (re)load for a user, and `clearMemberships` to
 *   reset.
 */
export function useUserMemberships({
  targetTabId,
  oktaOrigin,
  onError,
  onLoadingChange,
}: UseUserMembershipsOptions): UseUserMembershipsReturn {
  // `undefined`, not `[]`: nobody has read this user's groups yet, which is a
  // different claim from having read them and found none.
  const [memberships, setMemberships] = useState<GroupMembership[] | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<ReadFailure | null>(null);
  // Starts `unresolved` — "nobody has tried yet" — which is a different claim
  // from the `unavailable` an attempt writes when it fails. Only ever written
  // with what an attempt actually saw. See `UseUserMembershipsReturn.rules`.
  const [ruleInventory, setRuleInventory] = useState<RuleInventoryState>({ status: 'unresolved' });

  // Own a useOktaApi slice so the group fetch routes through the background
  // scheduler. `makeApiRequest` is stable per `targetTabId`, so it does not widen
  // `loadMemberships`'s dependency surface.
  const { makeApiRequest } = useOktaApi({ targetTabId: targetTabId ?? null });

  // Held in a ref so `loadMemberships` keeps a stable identity regardless of
  // whether callers pass inline callbacks — the auto-load effect that depends
  // on it must not re-run on every render.
  const callbacksRef = useRef({ onError, onLoadingChange });
  callbacksRef.current = { onError, onLoadingChange };

  // Held in a ref for the same reason, and it matters more here: the origin
  // resolves a beat after mount, so keying the inventory callbacks on it would
  // change `loadMemberships`'s identity mid-flight and re-run every caller's
  // `[selectedUser, loadMemberships]` effect — one of which reloads with
  // `{ force: true }`. Read at call time instead, which is also the value the
  // load should be reading the org's rules for.
  const oktaOriginRef = useRef(oktaOrigin);
  oktaOriginRef.current = oktaOrigin;

  const reportError = useCallback((message: string | null) => {
    setError(message);
    if (message === null) setFailure(null);
    callbacksRef.current.onError?.(message);
  }, []);
  const reportLoading = useCallback((loading: boolean) => {
    setIsLoading(loading);
    callbacksRef.current.onLoadingChange?.(loading);
  }, []);

  /**
   * Derive the org's rule inventory from the snapshot, or `null` when the snapshot
   * cannot answer for this org yet.
   *
   * The join is computed here rather than stored, through `formatSnapshotRules`
   * with no group index and no `currentGroupId` — the inventory is org-wide and
   * analysis never reads a resolved name.
   *
   * The gate is `snapshotRulesCurrent`, not "the snapshot returned rows" (D-038):
   * a partial walk is a prefix of the org, a rule missing from it makes its target
   * group look untargeted, and a walk that started before a rule write this
   * session is not evidence of it. An org with genuinely zero rules is a real
   * answer that a row count cannot distinguish from a cold store.
   *
   * @returns The derived display rules, or `null` when no origin has resolved or
   * the `rules` walk has not completed for it.
   */
  const deriveSnapshotRuleInventory = useCallback(async (): Promise<FormattedRule[] | null> => {
    const origin = oktaOriginRef.current;
    if (!origin) return null;
    const meta = await orgSnapshotStore.getMeta('rules', origin);
    if (!snapshotRulesCurrent(meta)) return null;
    // Rows were zod-parsed against `oktaGroupRuleSchema` on write by the background
    // walk, so this is a read of already-validated data.
    const rawRules = await orgSnapshotStore.getCollection<OktaGroupRule>('rules', origin);
    return formatSnapshotRules(rawRules).rules;
  }, []);

  /**
   * Adopt the rule inventory only if it is already in hand, issuing no request.
   * Both reads are local. Finding nothing leaves the state alone rather than
   * writing `unavailable` — only a real attempt may claim a failure.
   *
   * @returns Whether the inventory was adopted. `false` is
   *   {@link ensureRuleInventory}'s cue to go and ask.
   */
  const adoptCachedRuleInventory = useCallback(async (): Promise<boolean> => {
    const cached = peek<FormattedRule[] | null>(cacheKeys.ruleInventory(oktaOriginRef.current));
    if (cached) {
      setRuleInventory({ status: 'available', rules: cached });
      return true;
    }
    const derived = await deriveSnapshotRuleInventory();
    if (!derived) return false;
    // Publish the join, not just the state: the next consumer — another user's
    // load, or this hook after a remount — then peeks it instead of paying the
    // quadratic conflict pass again.
    setEntry(cacheKeys.ruleInventory(oktaOriginRef.current), derived);
    setRuleInventory({ status: 'available', rules: derived });
    return true;
  }, [deriveSnapshotRuleInventory]);

  /**
   * Obtain the org rule inventory and publish it, returning what was obtained.
   *
   * Shared through the entity cache under {@link cacheKeys.ruleInventory} so the
   * memberships-cache-hit path and the fetcher path coalesce onto one request,
   * and so a second user's comparison reuses the first's answer.
   *
   * `null` is returned — and published as `unavailable` — only when an attempt
   * genuinely failed. It is never cached: banking a failure would keep every
   * later load reporting "could not be obtained" for the whole TTL, long after
   * the rules became reachable again.
   */
  const loadRuleInventory = useCallback(async (): Promise<FormattedRule[] | null> => {
    const key = cacheKeys.ruleInventory(oktaOriginRef.current);
    const rules = await getOrFetch<FormattedRule[] | null>(key, async () => {
      const derived = await deriveSnapshotRuleInventory();
      if (derived) {
        log.debug('Deriving the rule inventory from the org snapshot', { count: derived.length });
        return derived;
      }

      // The snapshot cannot answer for this org yet. The panel's org-rules
      // source walks once, shared with every other rules reader for the org —
      // the group view, the Rules tab — rather than this hook walking its own.
      log.debug('Snapshot cold - reading the org rules through the shared source');
      try {
        return (await loadOrgRules(makeApiRequest, oktaOriginRef.current)).rules;
      } catch {
        // The try can throw the org-rules read's errors, which may carry Okta's
        // errorSummary (D-106): log a fixed string, never the caught message.
        log.warn('Could not fetch rules for analysis');
        return null;
      }
    });

    if (rules === null) invalidate(key);

    setRuleInventory(rules === null ? { status: 'unavailable' } : { status: 'available', rules });
    return rules;
  }, [deriveSnapshotRuleInventory, makeApiRequest]);

  /**
   * Get the rule inventory from wherever it is, asking Okta only if nowhere local
   * has it. Adoption can legitimately find nothing — the entity cache is
   * per-session and the snapshot walk may not have run for this org — and without
   * the fall-through the state would stay `unresolved` for the life of the hook.
   *
   * The fall-through costs one paginated `GET /api/v1/groups/rules`, shared
   * org-wide under {@link cacheKeys.ruleInventory} and coalesced through the entity
   * cache, so a second user's load pays nothing.
   */
  const ensureRuleInventory = useCallback(async (): Promise<void> => {
    if (await adoptCachedRuleInventory()) return;
    await loadRuleInventory();
  }, [adoptCachedRuleInventory, loadRuleInventory]);

  const loadMemberships = useCallback(
    async (user: OktaUser, options?: { force?: boolean }) => {
      if (!targetTabId) {
        reportError('No Okta tab connected');
        setFailure({ code: 'no-tab' });
        return;
      }

      reportError(null);

      // Serve a fresh cached analysis instantly (no loading flash) unless forcing.
      // Re-navigating back to a user, or re-selecting one, then costs nothing.
      if (!options?.force) {
        const cached = peek<GroupMembership[]>(cacheKeys.userMemberships(user.id));
        if (cached) {
          setMemberships(cached);
          // Own the loading lifecycle fully: a caller (e.g. the Users tab's detected-
          // user "Load") may have flipped loading on before calling us, so clear it
          // here too — otherwise a cache hit leaves the spinner stuck on forever.
          reportLoading(false);
          // The analysis is cached; the inventory is per-instance state, so
          // without this a cache hit would leave it `unresolved` forever. Local
          // sources first, then one shared, coalesced rules listing. Not awaited,
          // so the cached analysis still renders without a loading flash.
          void ensureRuleInventory();
          return;
        }
      }

      reportLoading(true);

      // Set by the fetcher when it had to fall back to an unclassified result.
      // Read after the await so a coalesced caller sees it too.
      let degraded = false;

      try {
        // Fetch + analyze through the entity cache so concurrent callers de-dup and
        // the result is reused on remount. `force` bypasses cache + in-flight.
        const analyzedMemberships = await getOrFetch<GroupMembership[]>(
          cacheKeys.userMemberships(user.id),
          async () => {
            log.debug('Loading memberships for user:', user.id);

            // The user's groups and the org's rule inventory are independent
            // reads, so both are issued before either is awaited. The inventory
            // is org-wide and published either way: a failed groups read still
            // leaves the next load an inventory to classify against.
            // `null` is "we do not have the org's rules", which is NOT the same
            // as "the org has none" — conflating them is what turns a failed
            // fetch into a confident "added by hand" for every group.
            const [groupsResponse, rules] = await Promise.all([
              getUserGroupsRequest(makeApiRequest, user.id),
              loadRuleInventory(),
            ]);

            if (!groupsResponse.success) {
              throw failedRequestError(groupsResponse, 'Failed to fetch user groups');
            }

            // `groupsResponse.data` is `{ group, membershipType, addedDate }[]`.
            // Every row is untrusted until it parses, and it is parsed here, before
            // the analysis and the cache, so every reader of the cached rows reads
            // validated ones. A row that fails fails the load: a list missing a row
            // is not the user's groups (the rule Ask's `readUserGroups` applies).
            const membershipData: Array<{ group?: unknown }> = groupsResponse.data || [];
            const unparsed = membershipData.map((m) => m.group ?? m);
            // The schema leaves `type` optional where `OktaGroup` requires it — the
            // same gap the unparsed cast this replaces carried.
            const rawGroups = parseOktaList(
              oktaGroupSchema,
              unparsed,
              'GET /api/v1/users/{id}/groups',
            ) as OktaGroup[];
            if (rawGroups.length !== unparsed.length) {
              throw new OktaResponseShapeError(
                'Okta returned a group this panel could not read, so this user’s group list is incomplete.',
              );
            }

            // No rule inventory → say "unknown", never "added by hand".
            if (rules === null) {
              degraded = true;
              log.warn('Rules unavailable; reporting memberships as unclassified', {
                userId: user.id,
                groups: rawGroups.length,
              });
              return unclassifiedMemberships(rawGroups);
            }

            // `rawGroups` is the user's complete group list: `getUserGroupsRequest`
            // followed every `Link` page. Handing it to the evaluator as group
            // context is what lets an `isMemberOf*` clause, and a rule excluding a
            // group this user is in, produce a verdict rather than an unevaluable.
            return analyzeMemberships(rawGroups, rules, user, {
              groups: groupContextOfGroups(rawGroups),
            });
          },
          { force: options?.force },
        );

        // An unclassified result describes the load that failed, not the org, so it
        // is shown and then forgotten rather than banked for the whole TTL.
        if (degraded) invalidate(cacheKeys.userMemberships(user.id));

        setMemberships(analyzedMemberships);
        log.debug('Loaded memberships:', { count: analyzedMemberships.length, degraded });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load user memberships';
        reportError(message);
        setFailure(readFailureOf(err));
        // Back to "not read". Blanking to `[]` here is what let a failed load be
        // rendered — and reasoned from — as "this user is in no groups".
        setMemberships(undefined);
        // `message` may be Okta's errorSummary and stays UI-only; the log gets a
        // fixed string (D-106).
        log.error('Membership loading failed');
      } finally {
        reportLoading(false);
      }
    },
    // Both inventory callbacks are keyed on stable values (`makeApiRequest`, and
    // the snapshot derive, which reads the origin from a ref rather than taking
    // it as a dep), so this keeps the stable identity the auto-load guard
    // depends on.
    [
      targetTabId,
      reportError,
      reportLoading,
      makeApiRequest,
      loadRuleInventory,
      ensureRuleInventory,
    ],
  );

  const clearMemberships = useCallback(() => {
    setMemberships(undefined);
    reportError(null);
  }, [reportError]);

  return {
    memberships,
    isLoading,
    error,
    failure,
    rules: ruleInventory,
    loadMemberships,
    clearMemberships,
  };
}
