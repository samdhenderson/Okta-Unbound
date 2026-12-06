/**
 * @module sidepanel/components/entityActivity/ActivityQueryView
 * @description An investigation view, opened from an event's pivot: every
 * event by one actor, in one request, or in one session, over a preset range
 * or an exact window the reader sets.
 *
 * @remarks
 * - Stacked over the pane it was opened from, inside the same tab panel; *Back* returns to it
 *   exactly as it was left.
 * - Its reads are its own, up to 3 pages a read, stated. Its events are held in memory only.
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
import { READ_COST } from './activityCopy';

/** Props for {@link ActivityQueryView}. */
export interface ActivityQueryViewProps {
  pivot: ActivityPivot;
  onBack: () => void;
  onPivot: (pivot: ActivityPivot) => void;
  readActivity: ReadActivity;
  recordedRequestIds?: ReadonlySet<string>;
  connected: boolean;
  /** The tab is visible. */
  isActive: boolean;
  /** What the reader pivoted from, for the Back control. */
  backLabel: string;
  ruleNames?: ReadonlyMap<string, string>;
  /** Injected clock, for stories. */
  now?: () => number;
}

/** The heading per pivot kind. */
function heading(pivot: ActivityPivot): string {
  if (pivot.by === 'actor') return `Everything by ${pivot.label}`;
  return pivot.by === 'transaction' ? 'Everything in this request' : 'Everything in this session';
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
  now = Date.now,
}) => {
  const scope = useMemo(() => pivotScope(pivot), [pivot]);
  const [range, setRange] = useState<ActivityRange>({ kind: 'preset', preset: '90d' });
  const [from, setFrom] = useState(() => localInput(now() - 4 * 3_600_000));
  const [to, setTo] = useState(() => localInput(now()));
  const [custom, setCustom] = useState(false);
  const [category, setCategory] = useState<ActivityKind | null>(null);
  const activity = useEntityActivity({
    scope,
    range,
    category,
    viewpoint: 'actor',
    readActivity,
    ready: isActive && connected,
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
        <h3 className="text-sm font-semibold text-neutral-900">{heading(pivot)}</h3>
        {pivot.by === 'actor' && pivot.actorType === 'User' && (
          <EntityLink type="user" id={pivot.id} name={pivot.label} />
        )}
        {pivot.by !== 'actor' && (
          <p className="font-mono text-xs break-all text-neutral-600">{pivot.id}</p>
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
            <Input type="datetime-local" label="From" size="sm" value={from} onChange={setFrom} />
            <Input type="datetime-local" label="To" size="sm" value={to} onChange={setTo} />
          </div>
          <p className="text-xs text-neutral-600">
            {`Times in ${utcOffset(now())}. The System Log keeps 90 days; the earliest you can read is ${formatDate(floorIso)}.`}
          </p>
          {windowError && <p className="text-xs text-danger-text">{windowError}</p>}
          <div className="flex flex-wrap items-center gap-(--sp-inline)">
            <Button type="submit" variant="primary" size="sm" disabled={Boolean(windowError)}>
              Read this window
            </Button>
            <span className="text-xs text-neutral-600">{READ_COST}</span>
          </div>
        </form>
      )}

      <EntityActivityPane
        subjectLabel={pivot.label}
        state={activity.state}
        connected={connected}
        viewpoint="actor"
        hideActor={pivot.by === 'actor'}
        emptyTitle={(since) => `No events since ${since}`}
        leading={rangeSelect}
        initialView="timeline"
        category={category}
        onCategoryChange={setCategory}
        onReadMore={activity.readMore}
        onRetry={activity.reload}
        onPivot={onPivot}
        currentPivot={pivot}
        ruleNames={ruleNames}
      />
    </div>
  );
};

export default ActivityQueryView;
