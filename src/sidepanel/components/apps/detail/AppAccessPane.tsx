/**
 * @module sidepanel/components/apps/detail/AppAccessPane
 * @description The app detail rung's default pane: who decides who gets this app, and on what
 * basis.
 *
 * @remarks
 * - Built from the org snapshot (and, for an app the snapshot did not walk, one read of its
 *   group assignments), so it opens at no or one request.
 * - In order: the health checks, the summary sentence with the withheld people total, then the
 *   assigned groups by priority.
 * - **syncing**: the org snapshot is still being read. Shows a skeleton and the count of
 *   collections read.
 * - **ready**: the answer. An app assigned to no group gets an `EmptyState` saying everyone who
 *   has it is assigned individually.
 * - **refused**: Okta refused the group-assignment read. Stated as an `EmptyState`, not an
 *   error banner.
 * - **failed**: the read failed. An `EmptyState` with a retry.
 */
import React, { useCallback, useState } from 'react';
import { EmptyState, Skeleton, type GroupNameResolver } from '../../shared';
import AccessHealthChecks from './AccessHealthChecks';
import AccessSummary, { PeopleLine } from './AccessSummary';
import AccessGroupRow from './AccessGroupRow';
import { summaryText } from './appAccessText';
import type { AppAccessState } from './useAppAccess';
import type { PeopleCountState } from './usePeopleCount';

/** Props for {@link AppAccessPane}. */
export interface AppAccessPaneProps {
  /** The app's display label. */
  appLabel: string;
  /** Where the Access answer stands. */
  state: AppAccessState;
  /** Where *Count people* stands. */
  count: PeopleCountState;
  /** The assigned-user total when already known, for an exact cost. */
  knownTotal: number | null;
  /** Start *Count people*; omitted when no tab is connected. */
  onCount?: () => void;
  /** Retry a failed read; omitted when no tab is connected. */
  onRetry?: () => void;
  /** Names the group ids inside rule conditions. */
  resolveGroupName?: GroupNameResolver;
  /** Open the Profiles pane. The individual-assignment check links to it. */
  onOpenProfiles?: () => void;
}

/** The Access pane, in whichever state its reads are in. */
const AppAccessPane: React.FC<AppAccessPaneProps> = ({
  appLabel,
  state,
  count,
  knownTotal,
  onCount,
  onRetry,
  resolveGroupName,
  onOpenProfiles,
}) => {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = useCallback((groupId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }, []);

  if (state.kind === 'syncing') {
    return (
      <div className="space-y-3" aria-busy="true">
        <p className="text-xs text-neutral-600" aria-live="polite">
          Syncing your org — {state.read} of {state.total} collections read.
        </p>
        <Skeleton variant="row" count={3} label={`Loading how ${appLabel} is assigned`} />
      </div>
    );
  }

  if (state.kind === 'refused') {
    return (
      <EmptyState
        icon="lock"
        title="Your admin role can't read this app's group assignments"
        description={`Okta refused the read, so the groups that give people ${appLabel} are not shown.`}
      />
    );
  }

  if (state.kind === 'failed') {
    return (
      <EmptyState
        icon="alert"
        title="The group assignments could not be read"
        description={`Okta did not answer the read of ${appLabel}'s group assignments, so nothing is shown.`}
        actions={onRetry ? [{ label: 'Try again', onClick: onRetry, variant: 'secondary' }] : []}
      />
    );
  }

  const { model } = state;

  if (model.groups.length === 0) {
    return (
      <div className="space-y-(--sp-rung)">
        <EmptyState
          icon="user"
          title={`${appLabel} is not assigned to any group`}
          description="Everyone who has it holds an individual assignment."
        />
        {/* Every state of the count — running, refused, failed, done — as the
            summary states it, so a walk is never invisible here either. */}
        <PeopleLine appLabel={appLabel} count={count} knownTotal={knownTotal} onCount={onCount} />
      </div>
    );
  }

  return (
    <div className="space-y-(--sp-rung)">
      <AccessHealthChecks
        findings={model.findings}
        appLabel={appLabel}
        groupCount={model.groups.length}
        individualCheck={model.individualCheck}
        onOpenProfiles={onOpenProfiles}
      />

      <AccessSummary
        summary={summaryText(model.tally, appLabel)}
        appLabel={appLabel}
        count={count}
        knownTotal={knownTotal}
        onCount={onCount}
      />

      <ul aria-label={`Groups assigned ${appLabel}, by priority`} className="space-y-1.5">
        {model.groups.map((row) => (
          <AccessGroupRow
            key={row.groupId}
            row={row}
            appLabel={appLabel}
            expanded={expanded.has(row.groupId)}
            onToggle={toggle}
            resolveGroupName={resolveGroupName}
          />
        ))}
      </ul>
    </div>
  );
};

export default AppAccessPane;
