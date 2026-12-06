/**
 * @module sidepanel/activity/activityWindow
 * @description The time windows an Activity read can ask for: a preset range ending now, or a
 * custom window inside the System Log's retention. It is pure.
 *
 * @remarks
 * - A preset is resolved against one injected `now` when a read starts, so every later page of
 *   that read, and the copy that says "since …", agree on the same instant.
 *
 * @see docs/activity.md
 */
import { SYSTEM_LOG_RETENTION_DAYS } from '../../shared/utils/systemLog';
import type { ActivityWindow } from './activityReadPlan';

export type { ActivityWindow };

/** A preset range ending now. */
export type ActivityRangePreset = '24h' | '7d' | '30d' | '90d';

/** What a pane asks for: a preset, or a custom window. */
export type ActivityRange =
  { kind: 'preset'; preset: ActivityRangePreset } | { kind: 'custom'; window: ActivityWindow };

/** Every preset, in menu order. */
export const ACTIVITY_PRESETS: readonly ActivityRangePreset[] = ['24h', '7d', '30d', '90d'];

/** Each preset's menu label. */
export const ACTIVITY_PRESET_LABELS: Record<ActivityRangePreset, string> = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Each preset's length. */
export const PRESET_MS: Record<ActivityRangePreset, number> = {
  '24h': DAY_MS,
  '7d': 7 * DAY_MS,
  '30d': 30 * DAY_MS,
  '90d': SYSTEM_LOG_RETENTION_DAYS * DAY_MS,
};

/**
 * The earliest instant the System Log still holds.
 *
 * @param now - Epoch millis.
 */
export function retentionFloor(now: number): number {
  return now - SYSTEM_LOG_RETENTION_DAYS * DAY_MS;
}

/**
 * Resolve a range to a bounded window. A custom window is clamped to the
 * retention floor and to `now`; one whose start is not before its end resolves
 * to `null`.
 *
 * @param range - The preset or custom window.
 * @param now - Epoch millis the preset ends at.
 */
export function resolveWindow(range: ActivityRange, now: number): ActivityWindow | null {
  if (range.kind === 'preset') {
    return {
      since: new Date(now - PRESET_MS[range.preset]).toISOString(),
      until: new Date(now).toISOString(),
    };
  }
  const since = Math.max(Date.parse(range.window.since), retentionFloor(now));
  const until = Math.min(Date.parse(range.window.until), now);
  if (!Number.isFinite(since) || !Number.isFinite(until) || since >= until) return null;
  return { since: new Date(since).toISOString(), until: new Date(until).toISOString() };
}

/**
 * A stable string for a range, part of the identity an owed load latches on.
 *
 * @param range - The range.
 */
export function rangeKey(range: ActivityRange): string {
  return range.kind === 'preset' ? range.preset : `${range.window.since}..${range.window.until}`;
}
