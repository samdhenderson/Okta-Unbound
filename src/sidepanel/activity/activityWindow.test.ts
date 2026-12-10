/**
 * Tests for the Activity windows: presets resolved against one instant, custom
 * windows clamped to the retention floor and to now.
 */
import { describe, it, expect } from 'vitest';
import { SYSTEM_LOG_RETENTION_DAYS } from '../../shared/utils/systemLog';
import { rangeKey, resolveWindow, retentionFloor } from './activityWindow';

const NOW = Date.parse('2026-11-04T12:00:00.000Z');
const DAY = 86_400_000;

describe('resolveWindow', () => {
  it('ends a preset at now; the 90-day preset is the whole retention window', () => {
    expect(resolveWindow({ kind: 'preset', preset: '90d' }, NOW)).toEqual({
      since: new Date(NOW - SYSTEM_LOG_RETENTION_DAYS * DAY).toISOString(),
      until: new Date(NOW).toISOString(),
    });
    expect(resolveWindow({ kind: 'preset', preset: '24h' }, NOW)?.since).toBe(
      new Date(NOW - DAY).toISOString(),
    );
  });

  it('clamps a custom window to the retention floor and to now, and refuses an empty one', () => {
    const window = { since: '2020-01-01T00:00:00.000Z', until: '2030-01-01T00:00:00.000Z' };
    expect(resolveWindow({ kind: 'custom', window }, NOW)).toEqual({
      since: new Date(retentionFloor(NOW)).toISOString(),
      until: new Date(NOW).toISOString(),
    });
    const backwards = { since: '2026-11-04T10:00:00.000Z', until: '2026-11-04T09:00:00.000Z' };
    expect(resolveWindow({ kind: 'custom', window: backwards }, NOW)).toBeNull();
  });

  it('keys a range so a different window is a different read', () => {
    expect(rangeKey({ kind: 'preset', preset: '7d' })).toBe('7d');
    expect(rangeKey({ kind: 'custom', window: { since: 'a', until: 'b' } })).toBe('a..b');
  });
});
