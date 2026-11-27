import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useReloadAfterSignIn } from './useReloadAfterSignIn';
import type { ReadFailure } from '../../shared/readFailure';

const scheduler = { expired: [] as number[] };
vi.mock('../contexts/SchedulerContext', () => ({
  useSchedulerStateIfMounted: () => ({ expiredSessionTabIds: scheduler.expired }),
}));

const expired: ReadFailure = { code: 'session-expired' };

beforeEach(() => {
  scheduler.expired = [];
});

describe('useReloadAfterSignIn', () => {
  it('reloads once when the suspension it saw is lifted', () => {
    const reload = vi.fn();
    scheduler.expired = [7];
    const { rerender } = renderHook(
      ({ failure }: { failure: ReadFailure | null }) => useReloadAfterSignIn(failure, reload),
      { initialProps: { failure: expired } },
    );
    expect(reload).not.toHaveBeenCalled();

    scheduler.expired = [];
    rerender({ failure: expired });
    expect(reload).toHaveBeenCalledTimes(1);

    // A later broadcast with the same failure does not reload again.
    rerender({ failure: expired });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never reloads before it has seen the suspension (a stale state is not a sign-in)', () => {
    const reload = vi.fn();
    renderHook(() => useReloadAfterSignIn(expired, reload));
    expect(reload).not.toHaveBeenCalled();
  });

  it('owes the reload while hidden and pays it when shown', () => {
    const reload = vi.fn();
    scheduler.expired = [7];
    const { rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useReloadAfterSignIn(expired, reload, enabled),
      { initialProps: { enabled: false } },
    );
    scheduler.expired = [];
    rerender({ enabled: false });
    expect(reload).not.toHaveBeenCalled();

    rerender({ enabled: true });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ignores every failure that is not the session ending', () => {
    const reload = vi.fn();
    const server: ReadFailure = { code: 'server', status: 503 };
    scheduler.expired = [7];
    const { rerender } = renderHook(() => useReloadAfterSignIn(server, reload));
    scheduler.expired = [];
    rerender();
    expect(reload).not.toHaveBeenCalled();
  });
});
