/**
 * @module sidepanel/components/apps/detail/AppActivityPane
 * @description The app detail rung's Activity pane: who changed this app's
 * assignments or settings, and when, over the System Log's 90 days.
 *
 * Presentational over {@link module:sidepanel/components/apps/detail/useAppActivity}'s
 * state. The first page (up to 1,000 events) is read when the pane is first
 * opened; this pane draws them 50 at a time behind *Show N more*, and offers the
 * next page — one more request, stated — only once every event read is shown.
 *
 * A count is stated as a total only when the window is exhausted. While another
 * page exists, the count line says how many were read and that older ones exist
 * (`docs/claims.md`, a page is not a total), and the filter pills carry no counts.
 * A 403 is a standing fact about the admin role and renders as an `EmptyState`,
 * never as an error banner. The retention line is always stated.
 */
import React, { useMemo, useState } from 'react';
import { Button, EmptyState, FilterPill, Skeleton } from '../../shared';
import { formatDateShort } from '../../../../shared/utils/dateFormat';
import ActivityDayList from './ActivityDayList';
import {
  ACTIVITY_KIND_LABELS,
  ACTIVITY_REVEAL_STEP,
  ACTIVITY_KINDS,
  countByKind,
  groupByDay,
  type ActivityKind,
} from './appActivity';
import type { AppActivityState } from './useAppActivity';

/** The retention fact, stated under every state that shows the window. */
const RETENTION = 'The System Log keeps 90 days; nothing earlier exists to show.';

/** Props for {@link AppActivityPane}. */
export interface AppActivityPaneProps {
  /** The app's display label. */
  appLabel: string;
  /** Where the read stands. */
  state: AppActivityState;
  /** Whether a tab is connected — without one, nothing can be read. */
  connected: boolean;
  /** Read the next page. */
  onLoadMore: () => void;
  /** Read the first page again. */
  onRetry: () => void;
}

/** `1 event` / `23 events`. */
function events(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? 'event' : 'events'}`;
}

/** The Activity pane. */
const AppActivityPane: React.FC<AppActivityPaneProps> = ({
  appLabel,
  state,
  connected,
  onLoadMore,
  onRetry,
}) => {
  const [filter, setFilter] = useState<ActivityKind | 'all'>('all');
  const [visible, setVisible] = useState(ACTIVITY_REVEAL_STEP);

  const items = state.kind === 'ready' ? state.items : null;
  const counts = useMemo(() => (items ? countByKind(items) : null), [items]);
  const filtered = useMemo(
    () => (items ? (filter === 'all' ? items : items.filter((item) => item.kind === filter)) : []),
    [items, filter],
  );
  const days = useMemo(() => groupByDay(filtered.slice(0, visible)), [filtered, visible]);

  if (state.kind === 'idle' && !connected) {
    return (
      <EmptyState
        icon="clock"
        title="No Okta tab connected"
        description={`Open an Okta admin tab to read ${appLabel}'s System Log activity.`}
      />
    );
  }

  if (state.kind === 'idle' || state.kind === 'loading') {
    return (
      <div className="space-y-3" aria-busy="true">
        <p className="text-xs text-neutral-600">Reading 1 page of the System Log…</p>
        <Skeleton variant="row" count={4} label={`Loading ${appLabel}'s activity`} />
      </div>
    );
  }

  if (state.kind === 'forbidden') {
    return (
      <EmptyState
        icon="lock"
        title="Your admin role can't read the System Log"
        description={`Okta refused the read, so who changed ${appLabel} is not shown.`}
      />
    );
  }

  if (state.kind === 'failed') {
    return (
      <EmptyState
        icon="alert"
        title="The System Log could not be read"
        description="Okta did not answer the read, so no activity is shown."
        actions={[{ label: 'Try again', onClick: onRetry, variant: 'secondary' }]}
      />
    );
  }

  const since = formatDateShort(state.since);
  const complete = state.next === null;

  if (state.items.length === 0 && complete) {
    return (
      <EmptyState
        icon="clock"
        title={`No changes to ${appLabel} since ${since}`}
        description={RETENTION}
      />
    );
  }

  const hidden = filtered.length - Math.min(visible, filtered.length);
  const reveal = Math.min(ACTIVITY_REVEAL_STEP, hidden);
  const pill = (key: ActivityKind | 'all', label: string, count: number | undefined) => (
    <FilterPill
      key={key}
      active={filter === key}
      onClick={() => {
        setFilter(key);
        setVisible(ACTIVITY_REVEAL_STEP);
      }}
    >
      {complete && count !== undefined ? `${label} ${count.toLocaleString()}` : label}
    </FilterPill>
  );

  return (
    <div className="space-y-(--sp-rung)">
      <div
        role="group"
        aria-label="Filter events by kind"
        className="flex flex-wrap gap-(--sp-inline)"
      >
        {pill('all', 'All', state.items.length)}
        {ACTIVITY_KINDS.filter((kind) => (counts?.[kind] ?? 0) > 0).map((kind) =>
          pill(kind, ACTIVITY_KIND_LABELS[kind], counts?.[kind]),
        )}
      </div>

      <div className="space-y-0.5">
        <p className="text-xs font-medium text-neutral-700" data-testid="activity-count-line">
          {complete
            ? `${events(filtered.length)} since ${since}`
            : `${events(filtered.length)} read so far, newest first. Older events are on the next page.`}
        </p>
        <p className="text-xs text-neutral-500">{RETENTION}</p>
      </div>

      {filtered.length > 0 ? (
        <ActivityDayList days={days} />
      ) : (
        <p className="text-sm text-neutral-600">No events of this kind have been read.</p>
      )}

      {reveal > 0 && (
        <Button variant="secondary" size="sm" onClick={() => setVisible((n) => n + reveal)}>
          {`Show ${reveal} more`}
        </Button>
      )}
      {reveal === 0 && state.next !== null && (
        <div className="space-y-1">
          <Button
            variant="secondary"
            size="sm"
            onClick={onLoadMore}
            loading={state.loadingMore}
            disabled={state.loadingMore}
          >
            Show older events
          </Button>
          <p className="text-xs text-neutral-500">
            {state.moreFailed
              ? 'The last read failed. Reads 1 more page of the System Log.'
              : 'Reads 1 more page of the System Log.'}
          </p>
        </div>
      )}
    </div>
  );
};

export default AppActivityPane;
