/**
 * @module sidepanel/components/users/GroupMembershipsList
 * @description The Groups pane of the user-detail rung: every group the user is in, what put
 * them there, and how much that answer is worth.
 *
 * @remarks
 * - The pane is one spine, **summary line, filter, source pills, rows, empty state**, shared
 *   with the rung's other panes. Its accounting line names every bucket that has rows and omits
 *   the ones that do not.
 * - A row carries {@link membershipVerdict}'s single badge and `membershipSourceLine`'s single
 *   sentence. The caveat, per-rule evidence, app grants, proof action and Okta deep link live
 *   inside {@link sidepanel/components/users/GroupMembershipRow}'s disclosure.
 * - Filter text, selected bucket and the set of open rows are local `useState`. The panes are
 *   hidden rather than unmounted, so they survive a pane switch. Open rows are held here so
 *   filtering a row out and back in does not close it.
 * - This is the only node holding the user's **whole** membership list, so it is the only one
 *   that builds the {@link module:shared/ruleEvaluator.RuleGroupContext} the clause checklists
 *   evaluate `isMemberOf*` against. The filtered `visible` list never feeds it.
 * - `GET /api/v1/users/{id}/groups` carries no attribution embed, so every badge here is the
 *   classifier's opinion. Supply `onProveMembershipSource` and each row gains an "Ask Okta"
 *   action that replaces one guess with Okta's own answer, one API call per row. Supply
 *   `onProveMembershipSources` and the pane asks about its unsettled rows itself; see
 *   {@link sidepanel/components/users/GroupMembershipsListProof}.
 * - Rows also carry a selection checkbox backed by the panel-wide basket
 *   ({@link module:sidepanel/selection/useRungSelection}), resolved against the complete
 *   `memberships` list so a pick survives a filter change. There is no Select-all, because this
 *   pane has no banner of its own to report a refused batch.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  EmptyState,
  FilterPill,
  IconButton,
  Input,
  ListSelectionControls,
  SelectModeScope,
  Skeleton,
  useSelectMode,
} from '../shared';
import Icon from '../shared/Icon';
import GroupMembershipRow from './GroupMembershipRow';
import { useRungSelection } from '../../selection/useRungSelection';
import { useMembershipProofs } from './GroupMembershipsListProof';
import {
  BUCKET_PILL_LABELS,
  filterMemberships,
  membershipSummaryLine,
  type MembershipBucket,
  type MembershipBucketFilter,
} from './membershipVerdict';
import type { MemberRuleAttribution } from '../../../shared/membership/memberRuleAttribution';
import { groupContextOf } from '../../../shared/membership/groupContext';
import { conditionExpressionOf } from '../../../shared/membership/ruleExpression';
import { extractReferencedGroupIds } from '../../../shared/rules/groupRuleIndex';
import { useGroupNameResolver } from '../../hooks/useGroupNameResolver';
import { useProgressOptional } from '../../contexts/ProgressContext';
import type { GroupMembership, OktaUser } from '../../../shared/types';

/** Stands in for an unread list where a derivation needs one. Shared, so it is one identity. */
const NONE: GroupMembership[] = [];

/** The pills, in the order the summary line reads its terms. */
const BUCKET_ORDER: readonly MembershipBucket[] = ['rule', 'direct', 'app', 'unresolved'];

/** Props for {@link GroupMembershipsList}. */
interface GroupMembershipsListProps {
  /**
   * The user's group memberships, each already classified as direct or
   * rule-based, or `undefined` when nobody has read them: before the first load,
   * or after one that failed.
   *
   * Distinct from `[]`, which is the claim *this user is in no groups*. The pane
   * renders the two differently, and the group context it publishes is withheld
   * for the unread case exactly as it is while loading.
   */
  memberships: GroupMembership[] | undefined;
  /**
   * The user the memberships belong to. Supplied, a rule-based row explains that
   * rule's condition clause by clause against them; without it the row shows the
   * raw condition.
   */
  user?: OktaUser;
  /**
   * When true, shows row skeletons, and withholds the group context, since
   * `memberships` is the user's complete set only once the load has settled.
   */
  isLoading: boolean;
  /** Group id to mark as the group being browsed elsewhere in the panel, if any. */
  currentGroupId?: string;
  /** Okta origin used to build admin-console deep links; links are hidden when absent. */
  oktaOrigin?: string | null;
  /**
   * Id of a group just added this session; its row plays a one-shot
   * `animate-affirm-flash`. Absent or non-matching ids render no flash.
   */
  recentlyAddedGroupId?: string | null;
  /**
   * Applications each group grants, keyed by group id. **Absent is not empty**: a
   * group with no entry renders no "Also grants" line rather than claiming it
   * grants nothing. This pane never fetches app assignments to fill the gap.
   */
  appsByGroupId?: Record<string, ReadonlyArray<{ id: string; name: string }>>;
  /**
   * Asks Okta which rules manage one membership
   * (`GET /api/v1/groups/{groupId}/users/{userId}/group-rules`), resolving to its
   * three-state answer. Supplied, each opened row gains an "Ask Okta" action.
   * **One API call per row.**
   */
  onProveMembershipSource?: (groupId: string) => Promise<MemberRuleAttribution>;
  /**
   * Asks Okta about several memberships as one tracked operation, resolving to
   * an answer per group id. Supplied, the pane asks about every row it could not
   * settle. A group with no entry was not asked.
   */
  onProveMembershipSources?: (
    groupIds: string[],
  ) => Promise<ReadonlyMap<string, MemberRuleAttribution>>;
  /**
   * The tab whose content script serves the group-name fallback. Absent, group ids
   * are still named from the memberships and the org snapshot.
   */
  targetTabId?: number | null;
  /**
   * Whether this pane is the one on screen. The panes stay mounted, and a hidden
   * one must not read the snapshot or issue the fallback fetch.
   */
  isActive?: boolean;
}

/**
 * The Groups pane: a user's memberships, each with one verdict and one source
 * line, filterable by text and by source bucket.
 */
const GroupMembershipsList: React.FC<GroupMembershipsListProps> = ({
  memberships: read,
  user,
  isLoading,
  currentGroupId,
  oktaOrigin,
  recentlyAddedGroupId,
  appsByGroupId,
  onProveMembershipSource,
  onProveMembershipSources,
  targetTabId,
  isActive = true,
}) => {
  const [query, setQuery] = useState('');
  const [bucket, setBucket] = useState<MembershipBucketFilter>('all');
  const [openGroupIds, setOpenGroupIds] = useState<ReadonlySet<string>>(() => new Set());

  /*
    The absence is normalised exactly once, here, beside the flag that stops it
    being read as a finding. Every derivation below wants a list; only the empty
    state and the group context care whether anyone fetched one.
  */
  const notRead = read === undefined;
  // Memoised, not `read ?? []` inline: a fresh array every render would change
  // the identity seven memos below key on, including the filtered list and the
  // group context.
  const memberships = useMemo(() => read ?? NONE, [read]);
  // The **full** membership list, never `visible`: ids resolve against whatever
  // list `useRungSelection` is handed, so the filtered view would drop a pick the
  // moment a filter hid its row.
  const groupEntities = useMemo(
    () => memberships.map((m) => ({ id: m.group.id, name: m.group.profile.name })),
    [memberships],
  );
  const selection = useRungSelection('group', groupEntities, (g) => g.name);
  const selectMode = useSelectMode();

  // The pane's contract is "tell me a group id"; the hook takes a whole
  // membership. This adapter is the seam, memoised so `prove` stays stable.
  const resolveProof = useMemo(
    () =>
      onProveMembershipSource
        ? (membership: GroupMembership) => onProveMembershipSource(membership.group.id)
        : undefined,
    [onProveMembershipSource],
  );
  const resolveProofs = useMemo(
    () =>
      onProveMembershipSources
        ? (rows: readonly GroupMembership[]) =>
            onProveMembershipSources(rows.map((row) => row.group.id))
        : undefined,
    [onProveMembershipSources],
  );
  const proofs = useMembershipProofs(resolveProof, resolveProofs);

  const summary = useMemo(() => membershipSummaryLine(memberships), [memberships]);
  const visible = useMemo(
    () => filterMemberships(memberships, query, bucket),
    [memberships, query, bucket],
  );

  // Built once for the whole pane, from `memberships` — never from `visible`, and
  // never per row. `undefined` while loading, and `undefined` when the load
  // failed: `isMemberOf*` is two-valued over the list it is given, so a partial
  // list is not a smaller answer but a wrong one.
  const groupContext = useMemo(
    () => (isLoading || notRead ? undefined : groupContextOf(memberships)),
    [isLoading, notRead, memberships],
  );

  // Live rows from `GET /api/v1/users/{id}/groups`, so they outrank the walked
  // snapshot the resolver falls back to.
  const knownGroupNames = useMemo(
    () => new Map(memberships.map((m) => [m.group.id, m.group.profile.name])),
    [memberships],
  );

  const { resolveGroupName, request: requestGroupNames } = useGroupNameResolver({
    targetTabId,
    oktaOrigin,
    known: knownGroupNames,
    enabled: isActive,
  });

  // Only the group ids the conditions on this screen mention. A negated
  // `isMemberOfAnyGroup` names groups the user is by definition not in, which
  // `knownGroupNames` can never cover and an admin still needs read back as names.
  const referencedGroupIds = useMemo(
    () =>
      [
        ...new Set(
          memberships.flatMap((membership) =>
            membership.rules.flatMap((rule) =>
              extractReferencedGroupIds(conditionExpressionOf(rule)),
            ),
          ),
        ),
      ].filter((id) => !knownGroupNames.has(id)),
    [memberships, knownGroupNames],
  );

  useEffect(() => {
    if (referencedGroupIds.length > 0) requestGroupNames(referencedGroupIds);
  }, [referencedGroupIds, requestGroupNames]);

  /*
    The backstop rung of the certainty ladder: the same endpoint the row's button
    uses, fired without a click for memberships the panel cannot settle
    (`attribution` other than `exact`), because hedging is not an option.

    Scoped hard, since this rung costs a call per row: only unsettled rows, only
    while the pane is on screen and the load has settled, and once per row per
    hook instance (enforced inside `proveAll`). The rows go as one tracked
    operation, so the activity bar shows it and can cancel it. The bar holds one
    operation, so this one waits until the bar is free.
  */
  const barIsBusy = useProgressOptional()?.progress.isLoading ?? false;
  const unsettled = useMemo(
    () => (isLoading ? [] : memberships.filter((m) => m.attribution !== 'exact')),
    [isLoading, memberships],
  );

  useEffect(() => {
    if (!isActive || barIsBusy || unsettled.length === 0) return;
    proofs.proveAll(unsettled);
  }, [isActive, barIsBusy, unsettled, proofs]);

  const toggleRow = (groupId: string) =>
    setOpenGroupIds((current) => {
      const next = new Set(current);
      if (!next.delete(groupId)) next.add(groupId);
      return next;
    });

  const clearFilters = () => {
    setQuery('');
    setBucket('all');
  };

  const hasMemberships = memberships.length > 0;

  return (
    // Chromeless, like its two sibling panes: the rung's `UserDetailPanel` owns
    // the one card the three panes share.
    <SelectModeScope mode={selectMode}>
      <section aria-label="Group memberships">
        {hasMemberships && !isLoading && (
          // No band chrome: like Apps and Profile, this zone sits on the shared
          // card's plain white and is grouped by spacing alone.
          <div className="space-y-(--sp-field) p-(--sp-card) pb-0">
            {/* Every bucket with rows is named; one with none is omitted, not zeroed.
              Select trails it, as it trails every list's count line. */}
            <div className="flex flex-wrap-reverse items-center justify-between gap-x-(--sp-inline) gap-y-1">
              <p className="text-xs text-neutral-600">{summary}</p>
              <ListSelectionControls selectMode={selectMode} />
            </div>

            <Input
              size="sm"
              type="search"
              value={query}
              onChange={setQuery}
              ariaLabel="Filter group memberships"
              placeholder="Filter groups or rules…"
              icon={<Icon type="search" size="sm" />}
              trailingInteractive
              trailing={
                query ? (
                  <IconButton
                    label="Clear the group filter"
                    variant="ghost"
                    size="sm"
                    onClick={() => setQuery('')}
                  >
                    <Icon type="close" size="sm" />
                  </IconButton>
                ) : undefined
              }
            />

            <div className="flex flex-wrap gap-(--sp-inline)">
              <FilterPill active={bucket === 'all'} onClick={() => setBucket('all')}>
                All
              </FilterPill>
              {BUCKET_ORDER.map((value) => (
                <FilterPill
                  key={value}
                  active={bucket === value}
                  onClick={() => setBucket(value)}
                  title={`Show only ${BUCKET_PILL_LABELS[value].toLowerCase()} memberships`}
                >
                  {BUCKET_PILL_LABELS[value]}
                </FilterPill>
              ))}
            </div>
          </div>
        )}

        {isLoading ? (
          // The rows are a known height, so nothing shifts when they land.
          <div className="space-y-(--sp-rung) p-(--sp-card)">
            <Skeleton variant="row" size="lg" count={4} label="Loading group memberships..." />
          </div>
        ) : notRead ? (
          /*
          The read failed, so the pane has nothing to say — and says that, rather
          than "not a member of any groups", which is a finding it does not hold.
          The failure itself is already on screen: the tab banners it above.
        */
          <div className="flex flex-col items-center justify-center py-12">
            <p className="text-sm text-neutral-500">This user’s groups could not be read</p>
          </div>
        ) : !hasMemberships ? (
          <div className="flex flex-col items-center justify-center py-12">
            <p className="text-sm text-neutral-500">This user is not a member of any groups</p>
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon="users"
            title="No memberships match"
            description="No group matches this filter, either by name or by the rule that granted it."
            actions={[{ label: 'Clear filters', onClick: clearFilters, variant: 'secondary' }]}
          />
        ) : (
          <div className="space-y-(--sp-rung) p-(--sp-card)">
            {visible.map((membership) => (
              <GroupMembershipRow
                key={membership.group.id}
                membership={membership}
                user={user}
                groupContext={groupContext}
                resolveGroupName={resolveGroupName}
                isCurrentGroup={membership.group.id === currentGroupId}
                expanded={openGroupIds.has(membership.group.id)}
                onToggle={toggleRow}
                oktaOrigin={oktaOrigin}
                flash={membership.group.id === recentlyAddedGroupId}
                appNames={appsByGroupId?.[membership.group.id]?.map((app) => app.name)}
                proofEnabled={proofs.enabled}
                proofOutcome={proofs.outcomeFor(membership.group.id)}
                onProve={proofs.prove}
                selected={selection.selectedIds.has(membership.group.id)}
                onToggleSelect={selection.toggleSelect}
              />
            ))}
          </div>
        )}
      </section>
    </SelectModeScope>
  );
};

export default GroupMembershipsList;
