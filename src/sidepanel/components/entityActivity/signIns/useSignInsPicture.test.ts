/**
 * Hook tests for the Sign-ins picture: checks already in the main read cost
 * nothing more; checks left out at the source are read a day at a time, and a
 * full page covers only back to its oldest event.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { toActivityItems } from '../../../activity/activityItems';
import {
  browserSignIn,
  LISBON_EDGE,
  passportCheck,
} from '../../../activity/digest/digest.fixtures';
import type { SystemLogEvent } from '../../../../shared/schemas/okta';
import type { EntityActivityState } from '../useEntityActivity';
import { checksReadAt, useSignInsPicture } from './useSignInsPicture';

const WINDOW = { since: '2026-11-27T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const USER = '00uFAKEalex';

const ready = (events: SystemLogEvent[], leftOut: 'background' | null): EntityActivityState => ({
  kind: 'ready',
  items: toActivityItems(events, { viewpoint: 'user', subjectId: USER }),
  next: null,
  window: WINDOW,
  readFrom: WINDOW.since,
  reading: null,
  stopped: null,
  leftOut,
  category: null,
});

/** The picture, which a ready read always has. */
function present<T>(value: T | null): T {
  if (value === null) throw new Error('no picture');
  return value;
}

describe('useSignInsPicture', () => {
  it('builds clients and "two places" from a main read that carried the checks', () => {
    const events = [
      ...passportCheck('2026-12-02T21:05:00.000Z'),
      ...browserSignIn('2026-12-02T21:03:00.000Z', { client: LISBON_EDGE }),
    ];
    const read = vi.fn();
    const { result } = renderHook(() => useSignInsPicture(USER, ready(events, null), read));
    expect(result.current?.background).toEqual({ kind: 'main' });
    expect(result.current?.clients.map((client) => client.label)).toEqual(['Kandji Passport']);
    expect(result.current?.alerts).toHaveLength(1);
    expect(read).not.toHaveBeenCalled();
  });

  it("reads one day's checks on request, and covers only what the page reached", async () => {
    const events = browserSignIn('2026-12-02T21:03:00.000Z', { client: LISBON_EDGE });
    const day = passportCheck('2026-12-02T21:05:00.000Z').filter(
      (event) => event.eventType === 'user.authentication.sso',
    );
    const read = vi.fn().mockResolvedValue([
      {
        key: 'background-checks',
        answer: { outcome: 'read', value: { events: day, next: 'more' } },
      },
    ]);
    const state = ready(events, 'background');
    const { result } = renderHook(() => useSignInsPicture(USER, state, read));
    const current = () => present(result.current);
    const at = Date.parse('2026-12-02T21:03:00.000Z');
    expect(checksReadAt(current(), at)).toBe(false);

    act(() => current().readDay(at));
    await waitFor(() => expect(result.current?.clients).toHaveLength(1));
    const [, [query]] = read.mock.calls[0];
    expect(query.limit).toBe(300);
    expect(new Date(query.window.since).getHours()).toBe(0);
    // The page had more: covered from its oldest event, not from midnight.
    expect(checksReadAt(current(), Date.parse('2026-12-02T21:05:00.000Z'))).toBe(true);
    expect(checksReadAt(current(), at)).toBe(false);
    expect(result.current?.alerts).toHaveLength(1);

    // Reading again asks only for the part of the day still unread.
    act(() => current().readDay(at));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    const [, [again]] = read.mock.calls[1];
    expect(again.window.until).toBe(day[day.length - 1].published);
  });

  it('says a failed read failed and adds nothing', async () => {
    const read = vi
      .fn()
      .mockResolvedValue([{ key: 'background-checks', answer: { outcome: 'failed' } }]);
    const state = ready(browserSignIn('2026-12-02T21:03:00.000Z'), 'background');
    const { result } = renderHook(() => useSignInsPicture(USER, state, read));
    act(() => present(result.current).readDay(Date.parse('2026-12-02T21:03:00.000Z')));
    await waitFor(() =>
      expect(result.current?.background).toMatchObject({
        kind: 'by-day',
        failed: true,
        covered: [],
      }),
    );
  });
});
