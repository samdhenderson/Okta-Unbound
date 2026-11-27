/**
 * @module sidepanel/components/users/UserComparisonView
 * @description The two-user comparison surface itself, independent of how it is shown.
 *
 * Purely presentational: every piece of state (search, load, bucketing,
 * similarity, optimistic group-copy) is owned by
 * {@link sidepanel/hooks/useUserComparison.useUserComparison} and handed in whole
 * as {@link UserComparisonViewProps.comparison}.
 *
 * Groups and apps are *set* diffs; {@link ComparisonAttributesTab} is a *value*
 * diff and feeds no similarity figure — `overallSimilarity` averages exactly two
 * Jaccard terms, and attributes are not access.
 *
 * The hook lives in the host, not here, so the comparison's state survives while
 * the surface is hidden and `useUserComparison`'s reset effect — not an unmount —
 * is what clears it. "Change user" is rendered here for the same reason.
 *
 * The Attributes tab is editable for either user, and the save confirmation is
 * mounted here rather than inside the tab: a tab switch must not unmount a modal
 * with a write in flight.
 *
 * {@link ComparisonOverviewTab}'s optional `onViewClauses` is deliberately not
 * passed. `CauseWorklistRow` renders the jump for every row the callback exists
 * for, but a `manual-add` row is one no rule targets and a rule-less
 * `cannot-determine` row carries no `ruleId`, so whole remedy groups would
 * dead-end. The worklist degrades cleanly: each row still renders its
 * failing-clause evidence inline.
 */
import React from 'react';
import Button from '../shared/Button';
import LoadingSpinner from '../shared/LoadingSpinner';
import AlertMessage from '../shared/AlertMessage';
import ReadFailureAlert from '../shared/ReadFailureAlert';
import OpenInOktaLink from '../shared/OpenInOktaLink';
import ComparisonSearchPhase from './comparison/ComparisonSearchPhase';
import ComparisonHero from './comparison/ComparisonHero';
import ComparisonTabBar from './comparison/ComparisonTabBar';
import ComparisonOverviewTab from './comparison/ComparisonOverviewTab';
import ComparisonDiffTab from './comparison/ComparisonDiffTab';
import ComparisonAttributesTab from './comparison/ComparisonAttributesTab';
import ProfileSaveModal from './ProfileSaveModal';
import AppScopeIndicator from './comparison/AppScopeIndicator';
import GroupSourceIndicator from './comparison/GroupSourceIndicator';
import { groupParityRows, appParityRows } from './comparison/comparisonAnalytics';
import type { UserComparisonState } from '../../hooks/useUserComparison';
import type { OktaUser } from '../../../shared/types';

/** Props for {@link UserComparisonView}. */
export interface UserComparisonViewProps {
  /** The "context" user being compared from (the user currently in focus). */
  contextUser: OktaUser;
  /** The whole comparison view model, from the host's `useUserComparison` instance. */
  comparison: UserComparisonState;
  /**
   * Okta org origin, for the deep link offered against a group the context user
   * must *leave*. Absent, {@link OpenInOktaLink} renders nothing and the group is
   * named without an action.
   */
  oktaOrigin?: string | null;
}

/**
 * Renders the comparison of the context user against a second, searched-for user:
 * shared/unique groups and app assignments, with missing groups copyable in either
 * direction.
 */
const UserComparisonView: React.FC<UserComparisonViewProps> = ({
  contextUser,
  comparison,
  oktaOrigin,
}) => {
  const {
    comparedUser,
    searchQuery,
    setSearchQuery,
    searchResults,
    resultsTruncated,
    isSearching,
    activeTab,
    setActiveTab,
    groupBuckets,
    appBuckets,
    causes,
    attributeParity,
    attributeConfig,
    attributeRuleReads,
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
  } = comparison;

  return (
    <>
      {!comparedUser && (
        <ComparisonSearchPhase
          contextUser={contextUser}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          isSearching={isSearching}
          searchResults={searchResults}
          resultsTruncated={resultsTruncated}
          onSelectUser={selectUser}
        />
      )}

      {comparedUser && (
        <div className="space-y-(--sp-rung)">
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={changeUser} icon="refresh">
              Change user
            </Button>
          </div>

          <ComparisonHero
            contextUser={contextUser}
            comparedUser={comparedUser}
            contextName={contextName}
            comparedName={comparedName}
            similarity={overallSimilarity}
            // Says what the surviving number covers when the app half could not
            // be read.
            scopeNote={similarityScope === 'groups-only' ? 'groups only' : undefined}
            isLoading={isLoading}
          />

          <ComparisonTabBar activeTab={activeTab} onChange={setActiveTab} />

          {isLoading && (
            <div className="py-8">
              <LoadingSpinner size="xl" message="Crunching memberships and assignments…" centered />
            </div>
          )}

          {!isLoading && loadError && (
            <AlertMessage message={{ text: loadError, type: 'danger' }} />
          )}

          {!isLoading && !loadError && comparedGroupsFailure && (
            <ReadFailureAlert
              subject={`${comparedName}’s groups did not load, so there is nothing to compare.`}
              failure={comparedGroupsFailure}
              onRetry={retryComparedGroups}
            />
          )}

          {!isLoading && !loadError && !comparedGroupsFailure && (
            <>
              {addError && (
                <AlertMessage
                  message={{ text: addError, type: 'danger' }}
                  onDismiss={() => setAddError(null)}
                />
              )}

              {/* Advisory, not blocking, and not dismissible: the numbers it
                  qualifies stay on screen, so the caveat has to as well. Above the
                  tab content so it is visible from the Overview too. */}
              {appsIncomplete && (
                <AlertMessage
                  message={{
                    text: 'Some app assignments could not be loaded. The app comparison is incomplete, and the match score covers groups only.',
                    type: 'warning',
                  }}
                />
              )}

              {activeTab === 'overview' && (
                <ComparisonOverviewTab
                  contextName={contextName}
                  comparedName={comparedName}
                  groupBuckets={groupBuckets}
                  appBuckets={appBuckets}
                  groupSimilarity={groupSimilarity}
                  appSimilarity={appSimilarity}
                  onJumpToGroups={() => setActiveTab('groups')}
                  onJumpToApps={() => setActiveTab('apps')}
                  // Classified upstream in `useUserComparison`. `onViewClauses` is
                  // deliberately not passed — see the module header.
                  causes={causes}
                  renderGroupAction={(reference) => {
                    // Granting a prerequisite group needs a real OktaGroup, and the
                    // only ones held in full are the compared user's own. Anything
                    // else is named without an action rather than fetched.
                    const match = groupBuckets.onlyCompared.find((m) =>
                      reference.match === 'id'
                        ? m.group.id === reference.value
                        : m.group.profile.name === reference.value,
                    );
                    if (!match) return null;
                    return (
                      <Button
                        size="sm"
                        variant="primary"
                        icon="plus"
                        loading={addingGroupId === match.group.id}
                        // The same GLOBAL single-flight lock the diff rows use, so
                        // a copy started here cannot race one started there.
                        disabled={addingGroupId !== null}
                        onClick={() => addToContext(match.group)}
                      >
                        Add
                      </Button>
                    );
                  }}
                  resolveGroupName={resolveGroupName}
                  renderBlockingGroupAction={(reference) => {
                    // Not a Remove button: dropping a membership is a destructive
                    // write on a group this surface never granted, so it is named
                    // and opened in Okta instead.
                    //
                    // `matchedGroupName` proves the user is in this group, but only
                    // an `id` reference carries something linkable; a name/prefix
                    // match resolves through their own memberships.
                    const groupId =
                      reference.match === 'id'
                        ? reference.value
                        : groupBuckets.onlyContext
                            .concat(groupBuckets.shared)
                            .find((m) => m.group.profile.name === reference.matchedGroupName)?.group
                            .id;
                    return (
                      <OpenInOktaLink
                        oktaOrigin={oktaOrigin}
                        target={{ type: 'group', id: groupId }}
                        label="Open group"
                      />
                    );
                  }}
                />
              )}

              {activeTab === 'groups' && (
                <ComparisonDiffTab
                  contextName={contextName}
                  comparedName={comparedName}
                  // One row per group either user holds, differences first. The
                  // buckets stay the source of truth; `groupParityRows` reshapes.
                  rows={groupParityRows(groupBuckets)}
                  noun="group"
                  emptyText="Neither user is in any groups."
                  renderContextAction={(row, recipientName) => {
                    // Re-find in the LIVE bucket rather than trusting the row:
                    // after a successful add the group moves to `shared` and the
                    // cell flips to a check in place.
                    const m = groupBuckets.onlyCompared.find((b) => b.group.id === row.id);
                    // An app masters its own roster, so a group-API add is
                    // rejected; the row states "Managed by app" instead.
                    if (!m || m.group.type === 'APP_GROUP') return null;
                    return (
                      <Button
                        size="sm"
                        variant="primary"
                        icon="plus"
                        // Fills its third, so it matches the cell opposite.
                        fullWidth
                        loading={addingGroupId === m.group.id}
                        // GLOBAL single-flight lock, not a per-row one: a copy
                        // started anywhere disables every other Add. Keep verbatim.
                        disabled={addingGroupId !== null}
                        onClick={() => addToContext(m.group)}
                      >
                        {/* Names the recipient — this cell's own user, who is
                            exactly who `addToContext` adds the group to. */}
                        Add {recipientName}
                      </Button>
                    );
                  }}
                  renderComparedAction={(row, recipientName) => {
                    // Mirror image, on the other side. Same lock, same in-place
                    // success, and the same "the button names who receives" rule.
                    const m = groupBuckets.onlyContext.find((b) => b.group.id === row.id);
                    if (!m || m.group.type === 'APP_GROUP') return null;
                    return (
                      <Button
                        size="sm"
                        variant="primary"
                        icon="plus"
                        fullWidth
                        loading={addingGroupId === m.group.id}
                        disabled={addingGroupId !== null}
                        onClick={() => addToCompared(m.group)}
                      >
                        Add {recipientName}
                      </Button>
                    );
                  }}
                  renderMeta={(row) => {
                    // A shared row's membership is ONE user's, so stating a source
                    // would present one user's provenance as describing both.
                    if (row.inContext && row.inCompared) return null;
                    return <GroupSourceIndicator membership={row.membership} />;
                  }}
                />
              )}

              {activeTab === 'attributes' && (
                <ComparisonAttributesTab
                  contextName={contextName}
                  comparedName={comparedName}
                  // Ordered by the pure module (differences first, then the
                  // config's order, then A–Z); the tab never re-sorts.
                  rows={attributeParity.rows}
                  // Kept and counted rather than dropped.
                  hiddenRows={attributeParity.hiddenRows}
                  hiddenDifferences={attributeParity.hiddenDifferences}
                  config={attributeConfig}
                  ruleReads={attributeRuleReads}
                  // Either user's profile is editable from this tab; the two
                  // editors are independent and each reports its own `canEdit`.
                  contextEdit={attributeEdit?.context}
                  comparedEdit={attributeEdit?.compared}
                />
              )}

              {activeTab === 'apps' && (
                <ComparisonDiffTab
                  contextName={contextName}
                  comparedName={comparedName}
                  rows={appParityRows(appBuckets)}
                  noun="app"
                  // An empty list is a finding only when the walk completed.
                  emptyText={
                    appsIncomplete
                      ? 'App assignments could not be loaded for this comparison.'
                      : 'Neither user is assigned any apps.'
                  }
                  // An app assignment is not copyable from this surface.
                  renderMeta={(row) => {
                    // `shared` is derived from the COMPARED user's assignments
                    // alone, so a shared row's scope describes only one of them.
                    if (row.inContext && row.inCompared) {
                      return <AppScopeIndicator state="notCompared" />;
                    }
                    const entries = row.inCompared
                      ? appBuckets.onlyCompared
                      : appBuckets.onlyContext;
                    const entry = entries.find((a) => a.id === row.id);
                    return <AppScopeIndicator state={entry?.scope ?? 'unknown'} />;
                  }}
                />
              )}
            </>
          )}

          {/* Mounted here, outside the loading/error branches, so a tab switch
              cannot unmount it mid-write. At most one is ever armed. */}
          {attributeEdit?.pendingSave && (
            <ProfileSaveModal
              changes={attributeEdit.pendingSave.changes}
              userName={attributeEdit.pendingSave.userName}
              onCancel={attributeEdit.pendingSave.cancel}
              onConfirm={attributeEdit.pendingSave.confirm}
              isSaving={attributeEdit.pendingSave.isSaving}
              report={attributeEdit.pendingSave.report}
              onAnalyze={attributeEdit.pendingSave.analyze}
              isAnalyzing={attributeEdit.pendingSave.isAnalyzing}
              resolveGroupName={attributeEdit.pendingSave.resolveGroupName}
              drafted={attributeEdit.pendingSave.drafted}
              groupContext={attributeEdit.pendingSave.groupContext}
              error={attributeEdit.pendingSave.error}
            />
          )}
        </div>
      )}
    </>
  );
};

export default UserComparisonView;
