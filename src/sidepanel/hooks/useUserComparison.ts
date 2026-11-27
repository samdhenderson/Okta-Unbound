/**
 * @module sidepanel/hooks/useUserComparison
 * @description Orchestrator for the two-user comparison surface.
 *
 * Composes the search, memberships, apps and group-copy hooks, owns the phase
 * switch (`comparedUser`) and `activeTab`, drives the two reset paths (the
 * surface going away and change-user), and derives the shared/only buckets plus
 * Jaccard similarity for groups and apps.
 *
 * The hook takes an abstract {@link UseUserComparisonOptions.isActive} — "the
 * surface is on screen" — because a host may hide it as a dialog or as a pushed
 * view. Every host keeps the hook mounted while the surface is away, so that flag
 * going false is the only thing preventing a stale comparison from coming back on
 * the next open.
 *
 * The debounced user search is the one thing here that reaches Okta without a
 * click, so it is gated separately on
 * {@link UseUserComparisonOptions.searchEnabled}.
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useUserSearch } from './useUserSearch';
import { useComparisonProfileEdit } from './useComparisonProfileEdit';
import { useUserMemberships } from './useUserMemberships';
import { useReloadAfterSignIn } from './useReloadAfterSignIn';
import { useComparisonApps } from './useComparisonApps';
import { useGroupCopy } from './useGroupCopy';
import { useOktaApi } from './useOktaApi';
import { useProfileDisplayConfig } from './useProfileDisplayConfig';
import { useEntityQuery } from '../cache/useEntityQuery';
import { cacheKeys, TTL_LONG } from '../cache/keys';
import { userDisplayName } from '../../shared/utils/userDisplay';
import {
  jaccard,
  bucketGroups,
  bucketApps,
  type TabKey,
} from '../components/users/comparison/comparisonAnalytics';
import { classifyAccessCauses } from '../components/users/comparison/accessCause';
import {
  attributeParityRows,
  type AttributeParityResult,
} from '../components/users/comparison/attributeParity';
import {
  allProfileAttributes,
  type AttributeDescriptor,
} from '../components/users/profileAttributes';
import { profileMastering } from '../components/users/profileEditability';
import { profileRuleReads, type ProfileRuleReads } from '../components/users/profileRuleReads';
import { useGroupNameResolver } from './useGroupNameResolver';
import { extractReferencedGroupIds } from '../../shared/rules/groupRuleIndex';
import type { OktaUser, GroupMembership } from '../../shared/types';
import type { OktaUserProfileSchema } from '../../shared/schemas/okta';

/**
 * The attribute dimension before a second user is picked: no rows, no hidden
 * rows, no differences. A frozen module-level constant so the memo below hands
 * back one stable reference across every render of the search phase.
 */
const NO_ATTRIBUTE_PARITY: AttributeParityResult = Object.freeze({
  rows: [],
  hiddenRows: [],
  hiddenDifferences: 0,
  differenceCount: 0,
});

/** The compared side's inventory before a second user is picked. One stable reference. */
const NO_ATTRIBUTES: readonly AttributeDescriptor[] = Object.freeze([]);

/**
 * Union two `profileRuleReads` maps, preserving each map's rule order. The chip
 * beside an attribute answers "does a rule read this?" for the pair, not for the
 * baseline alone — a rule reading `department` to grant the compared user a group
 * the context user lacks is exactly what this tab exists to surface.
 */
function mergeRuleReads(first: ProfileRuleReads, second: ProfileRuleReads): ProfileRuleReads {
  const merged: ProfileRuleReads = { ...first };
  for (const [name, ruleNames] of Object.entries(second)) {
    const held = merged[name];
    if (!held) {
      merged[name] = [...ruleNames];
      continue;
    }
    merged[name] = [...held, ...ruleNames.filter((ruleName) => !held.includes(ruleName))];
  }
  return merged;
}

/** Options for {@link useUserComparison}. */
export interface UseUserComparisonOptions {
  /**
   * Whether the comparison surface is on screen — `isOpen` for the dialog host,
   * "a comparison view is pushed" for the Users tab's view-stack host. Going false
   * triggers a full reset, so the next open/push starts pristine.
   */
  isActive: boolean;
  /**
   * Whether the surface may issue background user-search requests. Defaults to
   * {@link UseUserComparisonOptions.isActive}; the Users tab narrows it further with
   * its own tab-level `isActive`, since a hidden tab stays mounted and must not
   * spend scheduler budget.
   */
  searchEnabled?: boolean;
  /** The anchor user being compared against (left-hand side). */
  contextUser: OktaUser;
  /**
   * The context user's memberships, used to build the group buckets, or
   * `undefined` when nobody has read them — which here means the read **failed**:
   * the host disables *Compare* while the load is in flight, so this surface is
   * never entered mid-load.
   *
   * It is never substituted with `[]`. The rule evaluator answers every
   * `isMemberOf*` clause two-valued over the list it is given, so an empty list
   * is the claim *this user is in no groups* — and the cause worklist would go on
   * to recommend adding them to groups they may already hold. `undefined` makes
   * the comparison blocking instead, through the same `loadError` the compared
   * side already uses.
   */
  contextGroups: GroupMembership[] | undefined;
  /** Tab whose content script performs all comparison API calls. */
  targetTabId: number;
  /**
   * The connected org's origin: the profile schema is cached under
   * `cacheKeys.userSchema(oktaOrigin)` and the display configuration is stored per
   * org. Absent, both degrade rather than fail — the inventory falls back to the
   * user's own profile keys plus `BASE_PROFILE_ATTRIBUTES`.
   */
  oktaOrigin?: string | null;
  /** Called after groups are copied so the parent can refresh context data. */
  onGroupsChanged: () => void;
  /**
   * Publishes a context user the Attributes tab just saved, so every other surface
   * showing that person sees the new values. The context user is a prop, so only
   * the host that owns it can publish it. Absent, the context column offers no edit
   * affordance at all — a save nobody publishes leaves the panel rendering values
   * Okta no longer holds.
   */
  onContextUserUpdated?: (user: OktaUser) => void;
  /**
   * A second user already chosen upstream — a forwarded answer that named both
   * people. Fetched once when the surface opens and selected as if picked, so the
   * search phase is skipped. A fetch that fails leaves the search phase in place:
   * the reader picks, rather than seeing a comparison against nobody.
   */
  presetComparedUserId?: string | null;
}

/**
 * Orchestrates the two-user comparison: composes search, memberships, apps and the
 * group-copy concern; owns `comparedUser` (the phase switch) and `activeTab`, the
 * two reset paths, and the derived buckets and similarity.
 *
 * @param options - See `UseUserComparisonOptions`.
 * @returns The comparison view model — see {@link UserComparisonState}. Four
 *   properties of it are contracts rather than data:
 *
 *   - `loadError` (the baseline's list unread) and `comparedGroupsFailure` (the
 *     compared user's read failed, with `retryComparedGroups` as its recovery) are
 *     the group side and are blocking: without memberships there is
 *     no comparison, so the view replaces the tabs with them. `appsIncomplete` is the
 *     app side and is advisory: the view caveats instead of blanking,
 *     `appSimilarity` becomes `null`, and `similarityScope` reports `'groups-only'`.
 *   - `attributeParity` is a value diff over both users' profile attributes, split
 *     into the rows the display config shows and the rows it hides (kept and
 *     counted). It feeds no similarity figure.
 *   - `attributeEdit` is always present; a column that may not be edited says so
 *     through `canEdit` rather than by being absent, and the context column is
 *     read-only unless the host supplied `onContextUserUpdated`.
 *   - `causes` is `undefined` until the org rule inventory resolves — "not
 *     computed", which consumers must not render as a finding.
 *   - `attributeRuleReads` is `undefined` on the same grounds, plus whenever either
 *     user's group list is unread: an empty map is the finding *no rule reads any
 *     of these attributes*, and nothing established that.
 */
export function useUserComparison({
  isActive,
  searchEnabled,
  contextUser,
  contextGroups,
  targetTabId,
  oktaOrigin,
  onGroupsChanged,
  onContextUserUpdated,
  presetComparedUserId = null,
}: UseUserComparisonOptions) {
  const { searchQuery, setSearchQuery, searchResults, isSearching, resultsTruncated, clearSearch } =
    useUserSearch({
      targetTabId,
      // Hosts keep this hook mounted while the surface is hidden and the debounce
      // effect re-fires on `targetTabId` changes, so without this gate a hidden
      // comparison would re-run whatever query was last in its box.
      enabled: searchEnabled ?? isActive,
    });

  const {
    memberships: comparedGroups,
    isLoading: isLoadingGroups,
    failure: comparedGroupsFailure,
    // The org rule inventory that load already had in hand — re-exported, never
    // re-fetched. `null` ("we could not obtain it") is threaded through as
    // `null`; see `classifyAccessCauses` below.
    rules: ruleInventory,
    loadMemberships,
    clearMemberships,
  } = useUserMemberships({ targetTabId, oktaOrigin });

  const [comparedUser, setComparedUser] = useState<OktaUser | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');

  const { contextApps, comparedApps, isLoadingApps, appsLoaded, appsIncomplete, resetApps } =
    useComparisonApps({
      targetTabId,
      contextUserId: contextUser.id,
      comparedUser,
    });

  // Refresh the compared user's memberships after a group is copied onto them,
  // so the row re-buckets on the next load (mirrors the context-side refresh the
  // parent drives via onGroupsChanged).
  const onComparedGroupsChanged = useCallback(() => {
    if (comparedUser) void loadMemberships(comparedUser, { force: true });
  }, [comparedUser, loadMemberships]);

  const {
    addedToContextIds,
    addedToComparedIds,
    addingGroupId,
    addError,
    setAddError,
    addToContext,
    addToCompared,
    resetCopyState,
    resetForChangeUser,
  } = useGroupCopy({
    targetTabId,
    contextUser,
    comparedUser,
    onContextGroupsChanged: onGroupsChanged,
    onComparedGroupsChanged,
  });

  // Reset everything when the surface goes away. Hosts keep this hook mounted
  // across that, so this effect is the sole thing preventing the next open from
  // showing the previous comparison. Harmless on first mount (isActive=false).
  useEffect(() => {
    if (!isActive) {
      setComparedUser(null);
      resetApps();
      resetCopyState();
      setActiveTab('overview');
      clearSearch();
      clearMemberships();
    }
  }, [isActive, resetApps, resetCopyState, clearSearch, clearMemberships]);

  // Load the compared user's memberships whenever the selection changes.
  // Fire-and-forget and intentionally NOT cancellable (only the apps half is
  // guarded) — a stale membership response is allowed to land. Keyed on
  // [comparedUser] only; loadMemberships is stable (useCallback on [targetTabId]).
  useEffect(() => {
    if (comparedUser) loadMemberships(comparedUser);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comparedUser]);

  const selectUser = useCallback((user: OktaUser) => {
    setComparedUser(user);
    setActiveTab('overview');
  }, []);

  const changeUser = useCallback(() => {
    setComparedUser(null);
    resetApps();
    resetForChangeUser();
    setActiveTab('overview');
    clearMemberships();
    clearSearch();
  }, [resetApps, resetForChangeUser, clearMemberships, clearSearch]);

  /*
    `?? []` is reachable only while `loadError` is set, and `loadError` replaces
    the whole comparison body — so no bucket derived from this fallback is ever
    rendered. It is here to keep the derivation total, not to stand in for a list
    nobody read.
  */
  const groupBuckets = useMemo(
    () =>
      bucketGroups(
        contextGroups ?? [],
        comparedGroups ?? [],
        addedToContextIds,
        addedToComparedIds,
      ),
    [contextGroups, comparedGroups, addedToContextIds, addedToComparedIds],
  );

  const appBuckets = useMemo(
    () => bucketApps(contextApps, comparedApps),
    [contextApps, comparedApps],
  );

  // The Attributes dimension derives from `comparedUser`, the org schema and the
  // display config, and holds no new state: nulling `comparedUser` collapses every
  // value here to `NO_ATTRIBUTE_PARITY` / the baseline's own rule reads, so a stale
  // diff cannot survive a close-and-reopen. The schema is org-wide and cached
  // across comparisons.
  //
  // None of it touches `overallSimilarity` or `similarityScope`, which average
  // exactly two Jaccard terms: attributes are not access.

  const { getUserProfileSchema, getUserRaw } = useOktaApi({ targetTabId });

  // A preset second user: one validated read when the surface is on screen,
  // once per preset. The ref clears when the surface closes, so the same preset
  // forwarded again later loads again.
  const presetRequestedRef = useRef<string | null>(null);
  const presetEnabled = isActive && (searchEnabled ?? isActive);
  useEffect(() => {
    if (!isActive) presetRequestedRef.current = null;
  }, [isActive]);
  useEffect(() => {
    if (!presetEnabled || !presetComparedUserId) return;
    if (presetRequestedRef.current === presetComparedUserId) return;
    presetRequestedRef.current = presetComparedUserId;
    let cancelled = false;
    void getUserRaw(presetComparedUserId, { reason: 'Load the user to compare with' }).then(
      (user) => {
        if (!cancelled && user) selectUser(user);
      },
    );
    return () => {
      cancelled = true;
    };
    // `getUserRaw` is rebuilt each render by `useOktaApi`; keying on it would refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetEnabled, presetComparedUserId, selectUser]);

  // One org-wide request at TTL_LONG, shared with every other consumer of the same
  // key. Gated on the surface being visible and a user being picked: a hidden
  // comparison, and the search phase, have nothing to render it into.
  const { data: userSchema } = useEntityQuery<OktaUserProfileSchema | null>(
    cacheKeys.userSchema(oktaOrigin),
    getUserProfileSchema,
    { ttl: TTL_LONG, enabled: isActive && comparedUser !== null },
  );

  // Each side's inventory, derived once and shared by everything that needs it:
  // the reconciled config's vocabulary below, and each side's editor. The
  // editors take the inventory rather than re-deriving it, so an editor can
  // never offer a control for an attribute this surface does not list.
  const contextAttributes = useMemo(
    () => allProfileAttributes(contextUser, userSchema),
    [contextUser, userSchema],
  );

  const comparedAttributes = useMemo(
    () => (comparedUser ? allProfileAttributes(comparedUser, userSchema) : NO_ATTRIBUTES),
    [comparedUser, userSchema],
  );

  // Which profile sources each column's user is attached to — what turns an
  // org-wide `PROFILE_MASTER` into a verdict about one person. These are the app
  // lists the Apps tab already walked. `appsIncomplete` covers both users, so a
  // truncated walk on either side locks the mastered attributes on both.
  //
  // `appsLoaded` is load-bearing: both arrays start `[]` with `appsIncomplete`
  // false, so passing them straight through would read as a completed empty walk —
  // "attached to no profile source" — and unlock every mastered attribute.
  // `undefined` until a walk returns is the honest value, and it locks.
  const contextMastering = useMemo(
    () => profileMastering(appsLoaded ? contextApps : undefined, !appsIncomplete),
    [appsLoaded, contextApps, appsIncomplete],
  );

  const comparedMastering = useMemo(
    () => profileMastering(appsLoaded ? comparedApps : undefined, !appsIncomplete),
    [appsLoaded, comparedApps, appsIncomplete],
  );

  // The attribute vocabulary the config is reconciled against: the union of both
  // users' inventories, because an attribute only the compared user carries still
  // needs a configured placement — it is exactly the kind of difference this tab
  // exists to find.
  const knownAttributeNames = useMemo(() => {
    const names = new Set<string>();
    for (const attribute of contextAttributes) names.add(attribute.name);
    for (const attribute of comparedAttributes) names.add(attribute.name);
    return [...names];
  }, [contextAttributes, comparedAttributes]);

  // The same configuration the Users tab's Profile pane reads: categories, order,
  // labels and visibility. Two different groupings from one config would be a bug
  // an admin could never explain.
  const { config: attributeConfig } = useProfileDisplayConfig(oktaOrigin, knownAttributeNames);

  // Memoized: the comparison is a pushed view that re-renders on every nav change,
  // and rebuilding both users' inventories on each of those is waste.
  const attributeParity = useMemo(
    () =>
      comparedUser
        ? attributeParityRows(contextUser, comparedUser, userSchema, attributeConfig)
        : NO_ATTRIBUTE_PARITY,
    [contextUser, comparedUser, userSchema, attributeConfig],
  );

  // Which rules read each attribute and currently grant access — for the pair,
  // not for the baseline alone (see `mergeRuleReads`). `undefined` is "nobody
  // looked", and it is not the same answer as an empty map: a chip is a positive
  // claim that a rule reads this attribute, and an absent key is the equally
  // positive claim that none does.
  //
  // `unavailable` and `unresolved` collapse into that one `undefined` on purpose —
  // neither can name a rule, and this tab offers nothing an admin would do
  // differently between them.
  const attributeRuleReads = useMemo((): ProfileRuleReads | undefined => {
    // An unread membership list is the same "we cannot say" as an unresolved rule
    // inventory: `profileRuleReads` decides which rules grant access from the
    // group ids, so an empty list would report every rule as granting nothing.
    if (ruleInventory.status !== 'available' || !contextGroups) return undefined;
    const contextReads = profileRuleReads(ruleInventory.rules, contextUser, contextGroups);
    if (!comparedUser) return contextReads;
    // The pair's answer, or none. Falling back to the context column's map here
    // would publish the left user's chips as the pair's — and, worse, the right
    // user's unread attributes as read by nothing.
    if (!comparedGroups) return undefined;
    return mergeRuleReads(
      contextReads,
      profileRuleReads(ruleInventory.rules, comparedUser, comparedGroups),
    );
  }, [ruleInventory, contextUser, contextGroups, comparedUser, comparedGroups]);

  const contextName = userDisplayName(contextUser);
  const comparedName = comparedUser ? userDisplayName(comparedUser) : '';

  // One independent editor per column. Gated exactly as the schema read above is:
  // a hidden comparison, and the search phase, cannot enter edit mode or write.
  const attributeEdit = useComparisonProfileEdit({
    contextUser,
    contextName,
    contextAttributes,
    contextMastering,
    contextMemberships: contextGroups,
    ...(onContextUserUpdated === undefined ? {} : { onContextUserUpdated }),
    comparedUser,
    comparedName,
    comparedAttributes,
    comparedMastering,
    comparedMemberships: comparedGroups,
    onComparedUserUpdated: setComparedUser,
    rules: ruleInventory,
    oktaOrigin,
    targetTabId,
    enabled: isActive && comparedUser !== null,
  });

  // Why the compared user has group access the context user lacks, grouped by the
  // remedy that would close it. Memoized because classification parses every
  // targeting rule's condition and this is a pushed view that re-renders on every
  // nav change; the deps are the references `groupBuckets` is keyed on.
  //
  // Each inventory state maps to a different answer, and the three must not merge:
  //
  // - `unresolved` → `undefined`, which the worklist renders as "not computed".
  //   Classifying here would report `no-rule-inventory` ("the rules could not be
  //   loaded") for every row during the ordinary gap before they arrive — naming a
  //   failure that has not happened.
  // - `unavailable` → classify against `null`, which really does mean every row is
  //   `cannot-determine`. That is a true finding, not a placeholder.
  // - `available` → classify against the rules, empty array included. Substituting
  //   `[]` for either state above would read as "the org has no rules" and yield a
  //   confident `manual-add` — an instruction to add a user by hand, derived from
  //   rules nobody ever saw.
  const causes = useMemo(() => {
    if (ruleInventory.status === 'unresolved') return undefined;
    return classifyAccessCauses({
      onlyCompared: groupBuckets.onlyCompared,
      contextUser,
      rules: ruleInventory.status === 'available' ? ruleInventory.rules : null,
      // The context user's whole membership list, which lets an `isMemberOfGroup`
      // clause resolve instead of reporting "needs investigation". It is the list
      // the buckets were built from — Okta's own answer, not a filtered view — so a
      // clause finding no match really is a miss.
      contextGroups,
    });
  }, [groupBuckets.onlyCompared, contextUser, contextGroups, ruleInventory]);

  // Group ids embedded in a rule condition are unreadable on their own, and the
  // comparison's rules are fetched with `resolveGroupNames: false`, so nothing
  // upstream labels them. The shared resolver names an id neither user is a member
  // of — the id most likely to be on screen here — by fetching it.
  //
  // The two membership lists are passed as `known`: they are live rows, and they
  // win over a walked one.
  const knownGroupNames = useMemo(() => {
    const byId = new Map<string, string>();
    for (const membership of [...(contextGroups ?? []), ...(comparedGroups ?? [])]) {
      byId.set(membership.group.id, membership.group.profile.name);
    }
    return byId;
  }, [contextGroups, comparedGroups]);

  const { resolveGroupName, request: requestGroupNames } = useGroupNameResolver({
    targetTabId,
    oktaOrigin,
    known: knownGroupNames,
    enabled: isActive,
  });

  // Bounded to the ids this worklist is about to print: the group references the
  // classifier carried, plus any id inside a failing clause's own text (which
  // `FailingClauses` renders through `RuleExpressionText`). Never a walk over the
  // rule corpus.
  const referencedGroupIds = useMemo(() => {
    if (!causes) return [];
    const ids = new Set<string>();
    for (const cause of causes) {
      for (const reference of [...(cause.requiredGroups ?? []), ...(cause.blockingGroups ?? [])]) {
        if (reference.match === 'id') ids.add(reference.value);
      }
      for (const clause of cause.failingClauses) {
        for (const id of extractReferencedGroupIds(clause.expressionText)) ids.add(id);
      }
    }
    return [...ids];
  }, [causes]);

  useEffect(() => {
    if (referencedGroupIds.length > 0) requestGroupNames(referencedGroupIds);
  }, [referencedGroupIds, requestGroupNames]);

  const groupSimilarity = jaccard(
    groupBuckets.shared.length,
    groupBuckets.shared.length + groupBuckets.onlyCompared.length + groupBuckets.onlyContext.length,
  );
  // `null` when the app walk did not finish: an overlap ratio over a list short by
  // an unknown amount is not a percentage. The type is the enforcement — every
  // consumer has to say what it renders instead of a plausible-looking 0%.
  const appSimilarity = appsIncomplete
    ? null
    : jaccard(
        appBuckets.shared.length,
        appBuckets.shared.length + appBuckets.onlyCompared.length + appBuckets.onlyContext.length,
      );

  // With the app term unavailable the headline falls back to the group figure
  // alone rather than averaging in a fabricated zero, and `similarityScope` states
  // what the surviving number covers.
  const overallSimilarity = !comparedUser
    ? 0
    : appSimilarity === null
      ? groupSimilarity
      : Math.round((groupSimilarity + appSimilarity) / 2);
  const similarityScope: 'both' | 'groups-only' = appSimilarity === null ? 'groups-only' : 'both';

  const isLoading = isLoadingGroups || isLoadingApps;
  // Only the group side can produce a blocking error: `loadError` replaces the
  // whole comparison body, and a failed app read must not do that — the group half
  // is still worth showing. An incomplete app read travels as `appsIncomplete`
  // instead, which caveats rather than blanks.
  //
  // Both users' group lists are blocking, and for one reason: every claim this
  // surface makes — the buckets, the similarity figure, the cause worklist — is
  // answered from them. An unread baseline is as fatal as an unread comparison,
  // and saying so beats rendering a diff against nothing.
  //
  // The two are told apart because only one has a recovery here: the compared
  // user's read is this hook's own, so it carries a reason code and a retry; the
  // baseline's list belongs to the host, so it is a fixed sentence.
  const loadError = contextGroups
    ? null
    : `${userDisplayName(contextUser)}’s groups could not be read, so there is nothing to compare against.`;
  const retryComparedGroups = useCallback(() => {
    if (comparedUser) void loadMemberships(comparedUser, { force: true });
  }, [comparedUser, loadMemberships]);
  useReloadAfterSignIn(comparedGroupsFailure, retryComparedGroups, isActive);

  return {
    comparedUser,
    searchQuery,
    setSearchQuery,
    searchResults,
    isSearching,
    resultsTruncated,
    activeTab,
    setActiveTab,
    groupBuckets,
    appBuckets,
    causes,
    attributeParity,
    attributeConfig,
    attributeRuleReads,
    // Both columns' editors and the single confirmation on screen. A column that
    // cannot be edited says so with `canEdit`, never by being absent.
    attributeEdit,
    groupSimilarity,
    appSimilarity,
    overallSimilarity,
    similarityScope,
    appsIncomplete,
    isLoading,
    loadError,
    comparedGroupsFailure,
    retryComparedGroups,
    addingGroupId,
    addError,
    setAddError,
    addToContext,
    addToCompared,
    contextName,
    comparedName,
    resolveGroupName,
    selectUser,
    changeUser,
  };
}

/**
 * The comparison view model produced by {@link useUserComparison}. Passed whole
 * into the presentational {@link UserComparisonView}; the hook is instantiated by
 * the host, so its mount lifetime is the host's, not the visible surface's.
 */
export type UserComparisonState = ReturnType<typeof useUserComparison>;
