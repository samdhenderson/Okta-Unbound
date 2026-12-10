/**
 * @module sidepanel/components/entityActivity/ActivityQueryView
 * @description An investigation view, opened from an event's pivot: every
 * event by one actor, in one request, or in one session, over a preset range
 * or an exact window the reader sets.
 *
 * @remarks
 * - Stacked over the pane it was opened from, inside the same tab panel; *Back* returns to it
 *   exactly as it was left.
 * - It opens at the range of the pane it was opened from, not at 90 days. Its reads are its
 *   own, up to 3 pages a read, stated. Its events are held in memory only.
 * - Its filters are the pane's (`surface="investigation"`) and its first read waits for them.
 *
 * @see docs/activity.md
 */
import React, { useMemo, useState } from 'react';
import { Button, EntityLink, Input, Select } from '../shared';
import Icon from '../shared/Icon';
import EntityActivityPane from './EntityActivityPane';
import { useEntityActivity, type ReadActivity } from './useEntityActivity';
import type { ActivityKind } from '../../activity/activitySentences';
import { pivotScope, type ActivityPivot } from '../../activity/activityScope';
import {
  ACTIVITY_PRESETS,
  ACTIVITY_PRESET_LABELS,
  retentionFloor,
  type ActivityRange,
  type ActivityRangePreset,
} from '../../activity/activityWindow';
import { formatDate } from '../../../shared/utils/dateFormat';
import { READ_COST_TITLE } from './activityCopy';

/** Props for {@link ActivityQueryView}. */
export interface ActivityQueryViewProps {
  pivot: ActivityPivot;
  onBack: () => void;
  /** Open another view over this one, at the range this one is on. */
  onPivot: (pivot: ActivityPivot, range: ActivityRange) => void;
  readActivity: ReadActivity;
  recordedRequestIds?: ReadonlySet<string>;
  connected: boolean;
  /** The tab is visible. */
  isActive: boolean;
  /** The range of the pane this was opened from. Defaults to 90 days. */
  initialRange?: ActivityRange;
  /** The validated org origin, for Okta links and saved views. */
  oktaOrigin?: string | null;
  /** What the reader pivoted from, for the Back control. */
  backLabel: string;
  ruleNames?: ReadonlyMap<string, string>;
  /** `id` of the heading, so the level that holds this view can be named by it. */
  headingId?: string;
  /** Injected clock, for stories. */
  now?: () => number;
}

const DEFAULT_RANGE: ActivityRange = { kind: 'preset', preset: '90d' };

/** The heading per pivot kind. */
function heading(pivot: ActivityPivot): string {
  if (pivot.by === 'actor') return `${pivot.label}'s events`;
  return pivot.by === 'transaction' ? "This request's events" : "This session's events";
}

/** `2026-12-02T08:00` in local time, for a `datetime-local` field. */
function localInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** `UTC−07:00` for the local offset. */
function utcOffset(ms: number): string {
  const minutes = -new Date(ms).getTimezoneOffset();
  const sign = minutes >= 0 ? '+' : '−';
  const abs = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

/** The view. */
const ActivityQueryView: React.FC<ActivityQueryViewProps> = ({
  pivot,
  onBack,
  onPivot,
  readActivity,
  recordedRequestIds,
  connected,
  isActive,
  backLabel,
  ruleNames,
  initialRange = DEFAULT_RANGE,
  oktaOrigin = null,
  headingId,
  now = Date.now,
}) => {
  const scope = useMemo(() => pivotScope(pivot), [pivot]);
  const [range, setRange] = useState<ActivityRange>(initialRange);
  const [from, setFrom] = useState(() =>
    localInput(
      initialRange.kind === 'custom'
        ? Date.parse(initialRange.window.since)
        : now() - 4 * 3_600_000,
    ),
  );
  const [to, setTo] = useState(() =>
    localInput(initialRange.kind === 'custom' ? Date.parse(initialRange.window.until) : now()),
  );
  const [custom, setCustom] = useState(initialRange.kind === 'custom');
  const [filtersReady, setFiltersReady] = useState(false);
  const [category, setCategory] = useState<ActivityKind | null>(null);
  const activity = useEntityActivity({
    scope,
    range,
    category,
    viewpoint: 'actor',
    readActivity,
    ready: isActive && connected && filtersReady,
    recordedRequestIds,
    now,
  });

  const floor = retentionFloor(now());
  const fromMs = Date.parse(from);
  const toMs = Date.parse(to);
  const windowError =
    !Number.isFinite(fromMs) || !Number.isFinite(toMs)
      ? 'Enter both times.'
      : fromMs >= toMs
        ? 'The start must be before the end.'
        : null;
  const floorIso = new Date(floor).toISOString();

  const rangeSelect = (
    <Select
      size="sm"
      ariaLabel="Time range"
      value={custom ? 'custom' : range.kind === 'preset' ? range.preset : 'custom'}
      onChange={(value) => {
        if (value === 'custom') {
          setCustom(true);
          return;
        }
        setCustom(false);
        setRange({ kind: 'preset', preset: value as ActivityRangePreset });
      }}
      options={[
        ...ACTIVITY_PRESETS.map((value) => ({ value, label: ACTIVITY_PRESET_LABELS[value] })),
        { value: 'custom', label: 'Exact window…' },
      ]}
    />
  );

  return (
    <div className="space-y-(--sp-rung)">
      <div className="space-y-1">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <Icon type="arrow-left" size="sm" />
          {`Back to ${backLabel}`}
        </Button>
        <h3 id={headingId} className="text-sm font-semibold text-neutral-900">
          {heading(pivot)}
        </h3>
        {pivot.by === 'actor' && pivot.actorType === 'User' && (
          <EntityLink type="user" id={pivot.id} name={pivot.label} />
        )}
        {pivot.by !== 'actor' && (
          <p className="truncate font-mono text-xs text-neutral-600" title={pivot.id}>
            {pivot.id}
          </p>
        )}
      </div>

      {custom && (
        <form
          className="space-y-(--sp-inline) rounded-md border border-neutral-200 bg-white p-(--sp-row-x)"
          onSubmit={(event) => {
            event.preventDefault();
            if (windowError) return;
            setRange({
              kind: 'custom',
              window: {
                since: new Date(fromMs).toISOString(),
                until: new Date(toMs).toISOString(),
              },
            });
          }}
        >
          <div className="space-y-(--sp-inline)">
            <Input
              type="datetime-local"
              label="From"
              size="sm"
              value={from}
              onChange={setFrom}
              hint={`Times in ${utcOffset(now())}. Earliest: ${formatDate(floorIso)}.`}
            />
            <Input
              type="datetime-local"
              label="To"
              size="sm"
              value={to}
              onChange={setTo}
              error={windowError ?? undefined}
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            title={READ_COST_TITLE}
            disabled={Boolean(windowError)}
          >
            Read this window
          </Button>
        </form>
      )}

      <EntityActivityPane
        subjectLabel={pivot.label}
        state={activity.state}
        connected={connected}
        viewpoint="actor"
        hideActor={pivot.by === 'actor'}
        emptyTitle={(since) => `No events since ${since}`}
        surface="investigation"
        oktaOrigin={oktaOrigin}
        isActive={isActive}
        preset={range.kind === 'preset' ? range.preset : undefined}
        leading={rangeSelect}
        histogram
        onCategoryChange={setCategory}
        onFiltersReady={setFiltersReady}
        onReadMore={activity.readMore}
        onRetry={activity.reload}
        onPivot={(next) => onPivot(next, range)}
        currentPivot={pivot}
        ruleNames={ruleNames}
      />
    </div>
  );
};

export default ActivityQueryView;
