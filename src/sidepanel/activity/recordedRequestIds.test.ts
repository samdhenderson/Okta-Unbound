/**
 * @module sidepanel/activity/recordedRequestIds.test
 * @description The recorded-id store: cap, oldest out, and a new snapshot only on a change.
 *
 * @see docs/activity.md
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RECORDED_REQUEST_ID_CAP,
  getRecordedRequestIds,
  recordRequestId,
  resetRecordedRequestIds,
  subscribeRecordedRequestIds,
} from './recordedRequestIds';

afterEach(() => resetRecordedRequestIds());

describe('recordedRequestIds', () => {
  it('holds a recorded id and notifies once', () => {
    const listener = vi.fn();
    const off = subscribeRecordedRequestIds(listener);
    recordRequestId('req1');
    expect(getRecordedRequestIds().has('req1')).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    recordRequestId('req2');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps the snapshot when nothing changed and replaces it when something did', () => {
    recordRequestId('req1');
    const before = getRecordedRequestIds();
    recordRequestId('req1');
    recordRequestId('');
    expect(getRecordedRequestIds()).toBe(before);
    recordRequestId('req2');
    expect(getRecordedRequestIds()).not.toBe(before);
  });

  it('drops the oldest ids past the cap', () => {
    for (let i = 0; i < RECORDED_REQUEST_ID_CAP + 2; i++) recordRequestId(`req${i}`);
    const ids = getRecordedRequestIds();
    expect(ids.size).toBe(RECORDED_REQUEST_ID_CAP);
    expect(ids.has('req0')).toBe(false);
    expect(ids.has('req1')).toBe(false);
    expect(ids.has('req2')).toBe(true);
    expect([...ids][0]).toBe('req2');
  });

  it('forgets everything on reset, with a new snapshot', () => {
    recordRequestId('req1');
    const before = getRecordedRequestIds();
    resetRecordedRequestIds();
    expect(getRecordedRequestIds()).not.toBe(before);
    expect(getRecordedRequestIds().size).toBe(0);
  });
});
