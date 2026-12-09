/**
 * @module sidepanel/components/entityActivity/EntityActivityPane
 * @description An entity's Activity pane: what happened to it (or what an actor did), who or
 * what did it, and when, over a chosen window of the System Log: a filter bar, a status line,
 * the list under the view's picture (or a histogram, on an investigation), and a docked sheet
 * for the event you open.
 *
 * @remarks
 * - With a picture, the pane provides `ActivityFocus`: the picture's selection marks the rows
 *   it holds, a row under the pointer rings its stop, a row opened selects it on the picture,
 *   and the readout's *Show in list*, *Clear filters* and *Only this day in the list* act on
 *   this list. A picture draws every fact once, so a histogram is not drawn beside it.
 * - Presentational over {@link module:sidepanel/components/entityActivity/useEntityActivity}'s
 *   state and {@link module:sidepanel/components/entityActivity/useActivityPaneView}'s filters.
 * - The opening read covers the chosen range and kind, up to 3 pages (3,000 events), and is
 *   drawn as each page lands. The list draws 50 entries at a time behind *Show N more*.
 * - One status line says what was read. While older events remain it states how far back the
 *   read reaches and no total (`docs/claims.md`).
 * - A 403 is a standing fact about the admin role and renders as an `EmptyState`, never as an
 *   error banner.
 *
 * @see docs/activity.md
 */
import React, { useRef } from 'react';
import { Button, EmptyState, ReadFailureAlert, Skeleton } from '../shared';
import { formatDateShort } from '../../../shared/utils/dateFormat';
import { categoryOf } from '../../activity/activityFilterModel';
import type { ActivityKind, ActivityViewpoint } from '../../activity/activitySentences';
import type { ActivityPivot } from '../../activity/activityScope';
import type { ActivityRangePreset } from '../../activity/activityWindow';
import { instrumentWhen } from '../../activity/instrument';
import type { ViewSurface } from '../../activity/savedViewStore';
import type { EntityActivityState } from './useEntityActivity';
import ActivityDayList from './ActivityDayList';
import ActivityFilterBar from './ActivityFilterBar';
import ActivityHistogram from './ActivityHistogram';
import ActivityListFooter from './ActivityListFooter';
import ActivityPaneSheet from './ActivityPaneSheet';
import ActivityStatusLine from './ActivityStatusLine';
import ReadMorePress from './ReadMorePress';
import { RETENTION_LINE, pickedKindText } from './activityCopy';
import { RuleNamesContext } from './ruleNames';
import { ActivityFocusContext } from './ActivityFocus';
import { ACTIVITY_REVEAL_ROWS } from './useActivityFilters';
import { useActivityPaneView } from './useActivityPaneView';

/** Props for {@link EntityActivityPane}. */
export interface EntityActivityPaneProps {
  /** The entity's display label, for the loading and refusal copy. */
  subjectLabel: string;
  state: EntityActivityState;
  /** Whether a tab is connected; without one, nothing can be read. */
  connected: boolean;
  viewpoint: ActivityViewpoint;
  /** Where the pane lives: its last-used filters and saved views are filed under it. */
  surface: ViewSurface;
  /** The validated org origin: Okta links, saved views and last used are filed under it. */
  oktaOrigin?: string | null;
  /** The pane is on screen. Hidden, nothing is read from or written to storage. Defaults to `true`. */
  isActive?: boolean;
  /** The pane is about an actor: chips leave the actor out. */
  hideActor?: boolean;
  /** The preset in force; omitted where the window is set elsewhere. */
  preset?: ActivityRangePreset;
  onPresetChange?: (preset: ActivityRangePreset) => void;
  /** The kind to read changed (a filter on kind): read again; `null` for every kind. */
  onCategoryChange: (category: ActivityKind | null) => void;
  /** Told when last-used filters have been restored, so the read can wait for them. */
  onFiltersReady?: (ready: boolean) => void;
  /** Title of the empty state: what has not happened, since when. */
  emptyTitle: (since: string) => string;
  /** What the view leaves out, stated beside the count (`Excludes sign-ins.`). */
  note?: string;
  /** Controls before the search field: a view switch. */
  leading?: React.ReactNode;
  /** Draw a histogram over the list (an investigation, which has no picture). */
  histogram?: boolean;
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
  surface,
  oktaOrigin = null,
  isActive = true,
  hideActor = false,
  preset,
  onPresetChange,
  onCategoryChange,
  onFiltersReady,
  emptyTitle,
  note,
  leading,
  histogram = false,
  onReadMore,
  onRetry,
  onPivot,
  currentPivot,
  ruleNames = NO_RULE_NAMES,
  picture,
}) => {
  const list = useRef<HTMLDivElement>(null);
  const view = useActivityPaneView({
    state,
    viewpoint,
    hideActor,
    surface,
    oktaOrigin,
    isActive,
    preset,
    onPresetChange,
    onCategoryChange,
    onReadMore,
    onFiltersReady,
    onPivot,
    currentPivot,
    histogram,
    list,
  });
  const { ready, filters: f, focus, open, older } = view;

  const bar = (
    <ActivityFilterBar
      filters={f.filters}
      onChange={f.setFilters}
      searchText={f.searchText}
      onSearchText={f.setSearchText}
      preset={preset}
      onPresetChange={onPresetChange}
      leading={leading}
      facets={f.facets}
      labelOf={f.labelOf}
      views={f.views}
      searchRef={view.searchRef}
      kindTitle={pickedKindText(ready?.category ?? null)}
    />
  );

  if (state.kind === 'idle' && !connected) {
    return <EmptyState icon="clock" title="No Okta tab" description="Open an Okta admin tab." />;
  }

  if (state.kind === 'idle') {
    // Connected but not yet asked (the pane has not been on screen): nothing is in
    // flight, so no skeleton claims a read.
    return <div className="space-y-(--sp-rung)">{bar}</div>;
  }

  if (state.kind === 'loading') {
    return (
      <div className="space-y-(--sp-rung)" aria-busy="true">
        {bar}
        <p className="px-(--sp-row-x) text-xs text-neutral-600">{`Reading… page 1 of ${state.maxPages}`}</p>
        <Skeleton variant="row" count={4} label={`Loading ${subjectLabel}'s activity`} />
      </div>
    );
  }

  if (state.kind === 'forbidden') {
    return <EmptyState icon="lock" title="Your admin role can't read the System Log" />;
  }

  if (state.kind === 'stopped') {
    return (
      <div className="space-y-(--sp-rung)">
        {bar}
        <EmptyState
          icon="clock"
          title="Read stopped"
          actions={[{ label: 'Read again', onClick: onRetry, variant: 'secondary' }]}
        />
      </div>
    );
  }

  if (state.kind === 'failed') {
    // The read's own state carries no reason code, so none is guessed (`docs/ux-guidelines.md`).
    return (
      <div className="space-y-(--sp-rung)">
        {bar}
        <ReadFailureAlert
          subject="Activity did not load."
          failure={{ code: 'unreported' }}
          onRetry={onRetry}
        />
      </div>
    );
  }

  const since = formatDateShort(state.window.since);
  const kind = categoryOf(f.filters);
  const hidden = view.entries.length - Math.min(f.visible, view.entries.length);
  const reveal = Math.min(ACTIVITY_REVEAL_ROWS, hidden);
  const none = state.items.length === 0;
  const item = view.openItem;
  const onPicture = picture !== undefined && item !== null && focus.drawnIds.has(item.id);

  return (
    <RuleNamesContext.Provider value={ruleNames}>
      <ActivityFocusContext.Provider value={picture ? focus : null}>
        <div className="space-y-(--sp-rung)" onKeyDown={view.onKeyDown}>
          {bar}
          {picture}

          {histogram && (
            <div className="px-(--sp-row-x)">
              <ActivityHistogram
                items={view.histogramItems}
                window={state.window}
                read={{ readFrom: Date.parse(state.readFrom), complete: view.complete }}
                range={f.filters.window}
                onRange={f.setWindow}
                kinds={f.filters.kinds}
                onKind={(k) => f.toggle('kind', k, 'include')}
                refusedOnly={
                  f.filters.outcome.include.length === 1 &&
                  f.filters.outcome.include[0] === 'refused'
                }
                onRefused={() => f.toggle('outcome', 'refused', 'include')}
                onOpenItem={(id) => {
                  open.show(id);
                  focus.showInList([id]);
                }}
                pointedAt={view.pointedAt}
                older={older}
              />
            </div>
          )}

          {(!none || state.reading !== null) && (
            <div className="px-(--sp-row-x)">
              <ActivityStatusLine
                state={state}
                shown={f.filtered.length}
                older={older}
                note={note}
              />
            </div>
          )}

          {none ? (
            !older.available ? (
              <EmptyState
                icon="clock"
                title={kind ? `No events since ${since}` : emptyTitle(since)}
                description={preset === '90d' ? RETENTION_LINE : undefined}
              />
            ) : (
              state.reading === null && (
                <div className="space-y-1">
                  <EmptyState
                    icon="clock"
                    title={`No events back to ${instrumentWhen(Date.parse(state.readFrom))}`}
                  />
                  <div className="flex justify-center">
                    <ReadMorePress older={older} />
                  </div>
                </div>
              )
            )
          ) : f.filtered.length > 0 ? (
            <div ref={list}>
              <ActivityDayList
                days={view.days}
                viewpoint={viewpoint}
                hideActor={hideActor}
                openId={open.openId}
                onOpen={open.onOpen}
                onFollow={open.show}
                onOrder={open.setOrder}
                docked={item !== null}
                onHover={histogram ? view.onHover : undefined}
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-(--sp-inline) px-(--sp-row-x)">
              <p className="text-sm text-neutral-700">Nothing matches.</p>
              <Button
                variant="link"
                size="sm"
                onClick={() => {
                  f.clear();
                  f.setSearchText('');
                }}
              >
                Clear filters
              </Button>
            </div>
          )}

          <ActivityListFooter
            reveal={reveal}
            onReveal={() => f.setVisible(f.visible + reveal)}
            older={older}
            stopped={state.stopped}
          />

          <ActivityPaneSheet
            item={item}
            oktaOrigin={oktaOrigin}
            onClose={open.close}
            onStep={open.step}
            canStepPrevious={open.canStepPrevious}
            canStepNext={open.canStepNext}
            onFilter={f.only}
            labelOf={f.labelOf}
            onPivot={onPivot}
            currentPivot={currentPivot}
            actions={
              onPicture && item ? (
                <Button
                  variant="link"
                  size="sm"
                  onClick={() => {
                    focus.requestSelect([item.id]);
                    focus.showOnPicture();
                  }}
                >
                  Show on picture
                </Button>
              ) : undefined
            }
          />
        </div>
      </ActivityFocusContext.Provider>
    </RuleNamesContext.Provider>
  );
};

export default EntityActivityPane;
