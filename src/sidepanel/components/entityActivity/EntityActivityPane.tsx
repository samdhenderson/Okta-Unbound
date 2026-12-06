/**
 * @module sidepanel/components/entityActivity/EntityActivityPane
 * @description An entity's Activity pane: what happened to it (or what an
 * actor did), who or what did it, and when, over a chosen window of the System
 * Log, as a list under the view's picture, or, with no picture, with an
 * opt-in timeline (an investigation's pane).
 *
 * @remarks
 * - With a picture, the pane provides `ActivityFocus`: the picture's selection marks the rows
 *   it holds, a row under the pointer rings its stop, a row opened selects it on the picture,
 *   and the readout's *Show in list*, *Clear filters* and *Only this day in the list* act on
 *   this list. A picture draws every fact once, so the timeline toggle is not offered beside
 *   it.
 * - Presentational over {@link module:sidepanel/components/entityActivity/useEntityActivity}'s
 *   state.
 * - The opening read covers the chosen range and category, up to 3 pages (3,000 events), and
 *   is drawn as each page lands.
 * - The pane draws the list 50 at a time behind *Show N more*. It offers *Read 3 more pages*,
 *   its cost stated, only once every event read is shown and no read is running.
 * - A count is a total only once the window is read to its start. Until then the count line
 *   says how many were read and how far back, and filter pills carry no counts.
 * - A 403 is a standing fact about the admin role and renders as an `EmptyState`, never as an
 *   error banner. The retention line is always stated.
 *
 * @see docs/activity.md
 */
import React, { useMemo, useRef, useState } from 'react';
import { EmptyState, Skeleton } from '../shared';
import { formatDateShort } from '../../../shared/utils/dateFormat';
import { groupByDay } from '../../activity/activityItems';
import { toChangeEntries } from '../../activity/digest/changes';
import {
  ACTIVITY_KIND_LABELS,
  type ActivityKind,
  type ActivityViewpoint,
} from '../../activity/activitySentences';
import type { ActivityPivot } from '../../activity/activityScope';
import type { ActivityRangePreset } from '../../activity/activityWindow';
import type { EntityActivityState } from './useEntityActivity';
import ActivityControls from './ActivityControls';
import ActivityDayList from './ActivityDayList';
import ActivityTimeline from './ActivityTimeline';
import ActivityCountLine from './ActivityCountLine';
import { RETENTION_LINE } from './activityCopy';
import { RuleNamesContext } from './ruleNames';
import { ActivityFocusContext, type OlderEvents } from './ActivityFocus';
import ActivityListFooter from './ActivityListFooter';
import { useActivityFocusValue } from './useActivityFocusValue';
import { ACTIVITY_REVEAL_STEP, useActivityPaneFilters } from './useActivityPaneFilters';

/** Props for {@link EntityActivityPane}. */
export interface EntityActivityPaneProps {
  /** The entity's display label, for the loading and refusal copy. */
  subjectLabel: string;
  state: EntityActivityState;
  /** Whether a tab is connected; without one, nothing can be read. */
  connected: boolean;
  viewpoint: ActivityViewpoint;
  /** The pane is about an actor: chips leave the actor out. */
  hideActor?: boolean;
  /** The preset in force; omitted where the window is set elsewhere. */
  preset?: ActivityRangePreset;
  onPresetChange?: (preset: ActivityRangePreset) => void;
  /** The kind read; `null` for every kind. */
  category: ActivityKind | null;
  /** Read a kind instead: a new read, stated on its control. */
  onCategoryChange: (category: ActivityKind | null) => void;
  /** Title of the empty state: what has not happened, since when. */
  emptyTitle: (since: string) => string;
  /** One line saying what this view includes. */
  scopeNote?: string;
  /** Controls before the range: a view switch. */
  leading?: React.ReactNode;
  /** Open the timeline at first. Ignored beside a picture, which offers no timeline. */
  initialView?: 'list' | 'timeline';
  /** Read up to 3 more pages from where the last read stopped. */
  onReadMore: () => void;
  onRetry: () => void;
  onPivot?: (pivot: ActivityPivot) => void;
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
  /** Group-rule names by id, for rule-attributed rows. */
  ruleNames?: ReadonlyMap<string, string>;
  /** The view's picture, above the list once the read is ready. */
  picture?: React.ReactNode;
}

const NO_RULE_NAMES: ReadonlyMap<string, string> = new Map();

/** The pane. */
const EntityActivityPane: React.FC<EntityActivityPaneProps> = ({
  subjectLabel,
  state,
  connected,
  viewpoint,
  hideActor = false,
  preset,
  onPresetChange,
  category,
  onCategoryChange,
  emptyTitle,
  scopeNote,
  leading,
  initialView = 'list',
  onReadMore,
  onRetry,
  onPivot,
  currentPivot,
  ruleNames = NO_RULE_NAMES,
  picture,
}) => {
  const [view, setView] = useState<'list' | 'timeline'>(initialView);
  const [hovered, setHovered] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  const ready = state.kind === 'ready' ? state : null;
  const items = ready?.items ?? null;
  const complete = ready !== null && ready.next === null;
  const panel = useActivityPaneFilters({ items, complete, category, onCategoryChange });
  const { filters, filtered, visible, setVisible } = panel;
  const days = useMemo(
    () => groupByDay(toChangeEntries(filtered.slice(0, visible))),
    [filtered, visible],
  );
  const older: OlderEvents = {
    available: ready !== null && ready.next !== null,
    reading: (ready?.reading ?? null) !== null,
    failed: ready?.stopped === 'failed',
    onReadMore,
  };
  const focus = useActivityFocusValue({
    items: items ?? [],
    filtered,
    visible,
    reveal: (count) =>
      setVisible((n) =>
        Math.max(n, Math.ceil(count / ACTIVITY_REVEAL_STEP) * ACTIVITY_REVEAL_STEP),
      ),
    filters,
    changeFilters: panel.narrow,
    viewpoint,
    hideActor,
    onPivot,
    currentPivot,
    older,
    list,
  });
  const timeline = picture ? null : view;

  const controls = (
    <ActivityControls
      preset={preset}
      onPresetChange={(next) => {
        panel.resetNarrowing();
        onPresetChange?.(next);
      }}
      view={timeline ?? undefined}
      onViewChange={timeline ? setView : undefined}
      filters={filters}
      onFiltersChange={panel.changeFilters}
      kindCounts={panel.kindCounts}
      actorCounts={panel.actorCounts}
      presentKinds={panel.presentKinds}
      leading={leading}
    />
  );

  if (state.kind === 'idle' && !connected) {
    return (
      <EmptyState
        icon="clock"
        title="No Okta tab connected"
        description={`Open an Okta admin tab to read ${subjectLabel}'s System Log activity.`}
      />
    );
  }

  if (state.kind === 'idle') {
    // Connected but not yet asked (the pane has not been on screen): nothing is in
    // flight, so no skeleton claims a read.
    return <div className="space-y-3">{controls}</div>;
  }

  if (state.kind === 'loading') {
    return (
      <div className="space-y-3" aria-busy="true">
        {controls}
        <p className="text-xs text-neutral-600">
          {`Reading the System Log: page 1 of up to ${state.maxPages}.`}
        </p>
        <Skeleton variant="row" count={4} label={`Loading ${subjectLabel}'s activity`} />
      </div>
    );
  }

  if (state.kind === 'forbidden') {
    return (
      <EmptyState
        icon="lock"
        title="Your admin role can't read the System Log"
        description={`Okta refused the read, so ${subjectLabel}'s activity is not shown.`}
      />
    );
  }

  if (state.kind === 'stopped') {
    return (
      <div className="space-y-3">
        {controls}
        <EmptyState
          icon="clock"
          title="The read was stopped"
          description="It was stopped from the activity bar before a page was read, so no activity is shown."
          actions={[{ label: 'Read again', onClick: onRetry, variant: 'secondary' }]}
        />
      </div>
    );
  }

  if (state.kind === 'failed') {
    return (
      <div className="space-y-3">
        {controls}
        <EmptyState
          icon="alert"
          title="The System Log could not be read"
          description="Okta did not answer the read, so no activity is shown."
          actions={[{ label: 'Try again', onClick: onRetry, variant: 'secondary' }]}
        />
      </div>
    );
  }

  const since = formatDateShort(state.window.since);
  const hidden = filtered.length - Math.min(visible, filtered.length);
  const reveal = Math.min(ACTIVITY_REVEAL_STEP, hidden);

  return (
    <RuleNamesContext.Provider value={ruleNames}>
      <ActivityFocusContext.Provider value={picture ? focus : null}>
        <div className="space-y-(--sp-rung)">
          {controls}
          {picture}

          {timeline === 'timeline' && (
            <ActivityTimeline
              items={state.items}
              window={state.window}
              unreadBefore={complete ? null : Date.parse(state.readFrom)}
              brush={filters.brush}
              onBrush={(brush) => panel.narrow({ ...filters, brush })}
              marker={hovered}
              older={older}
            />
          )}

          <ActivityCountLine state={state} shown={filtered.length} scopeNote={scopeNote} />

          {state.items.length === 0 ? (
            complete && (
              <EmptyState
                icon="clock"
                title={
                  category
                    ? `No events of kind ${ACTIVITY_KIND_LABELS[category]} since ${since}`
                    : emptyTitle(since)
                }
                description={RETENTION_LINE}
              />
            )
          ) : filtered.length > 0 ? (
            <div ref={list}>
              <ActivityDayList
                days={days}
                viewpoint={viewpoint}
                hideActor={hideActor}
                onPivot={onPivot}
                currentPivot={currentPivot}
                onHover={timeline ? setHovered : undefined}
              />
            </div>
          ) : (
            <p className="text-sm text-neutral-600">No event read matches these filters.</p>
          )}

          <ActivityListFooter
            reveal={reveal}
            onReveal={() => setVisible((n) => n + reveal)}
            older={older}
            stopped={state.stopped}
          />
        </div>
      </ActivityFocusContext.Provider>
    </RuleNamesContext.Provider>
  );
};

export default EntityActivityPane;
