/**
 * Regression test for the cache-hit loading lifecycle in useUserMemberships.
 *
 * Callers flip the loading flag on before invoking `loadMemberships`, so the
 * cached early-return path must still report `loading: false` or the caller's
 * spinner never clears.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useUserMemberships } from './useUserMemberships';
import { peek, setEntry, resetEntityCache } from '../cache/entityCache';
import { getUserGroupsRequest } from './getUserGroupsRequest';
import type { OktaUser } from '../../shared/types';

// D-051: the load's catch must log a narrowed string, never the raw caught
// error object — `logger.error` always emits, including in production.
vi.mock('./getUserGroupsRequest', () => ({
  getUserGroupsRequest: vi.fn().mockRejectedValue(new Error('boundary validation failed')),
}));
const { logError } = vi.hoisted(() => ({ logError: vi.fn() }));
vi.mock('../../shared/utils/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: logError }),
}));

// A tab id is required, but the cache-hit path never touches chrome — provide a
// stub so an accidental network call would be observable (asserted below).
const tabsSendMessage = vi.fn();
globalThis.chrome = {
  tabs: { sendMessage: tabsSendMessage },
} as unknown as typeof chrome;

const user = { id: 'u1' } as OktaUser;

beforeEach(() => {
  vi.clearAllMocks();
  resetEntityCache();
});

describe('useUserMemberships cache-hit loading lifecycle', () => {
  it('clears the loading flag when serving a cached analysis', async () => {
    // Prime the cache so loadMemberships takes the early-return path.
    setEntry(['userMemberships', user.id], []);

    const onLoadingChange = vi.fn();
    const { result } = renderHook(() => useUserMemberships({ targetTabId: 1, onLoadingChange }));

    await act(async () => {
      await result.current.loadMemberships(user);
    });

    // The cache hit must report loading:false (the bug left it uncalled, so an
    // externally-set spinner never cleared) and must not hit the content script.
    expect(onLoadingChange).toHaveBeenCalledWith(false);
    expect(tabsSendMessage).not.toHaveBeenCalled();
  });
});

describe('useUserMemberships load failure logging (D-051)', () => {
  it('logs a narrowed message, never the raw caught error object', async () => {
    const { result } = renderHook(() => useUserMemberships({ targetTabId: 1 }));

    await act(async () => {
      await result.current.loadMemberships(user);
    });

    expect(logError).toHaveBeenCalledWith(
      'Membership loading error:',
      'boundary validation failed',
    );
    // Never the raw Error instance, and never anything by reference — only a string.
    for (const call of logError.mock.calls) {
      for (const arg of call) {
        expect(arg).not.toBeInstanceOf(Error);
      }
    }
  });
});

describe('a membership list nobody read is not an empty one', () => {
  /*
    The `getUserGroupsRequest` mock at the top of this file always rejects, so
    every load here takes the failure path.

    `[]` here is the claim *this user is in no groups*, and the rule evaluator
    answers `isMemberOf*` two-valued over whatever list it is handed — so a
    failed read published as `[]` made every clause resolve a confident `false`.
    The comparison's cause worklist then recommended adding the user to groups
    they may already hold. The distinction the hook already draws for `rules`
    (`available`-with-`[]` vs `unavailable`) is the same one, and this is the
    field it was missing on.
  */
  it('leaves memberships undefined after a load that failed', async () => {
    const { result } = renderHook(() => useUserMemberships({ targetTabId: 1 }));

    await act(async () => {
      await result.current.loadMemberships(user);
    });

    // Non-vacuity: the load really did run and really did fail.
    expect(result.current.error).toBe('boundary validation failed');
    expect(result.current.memberships).toBeUndefined();
  });

  it('starts undefined and returns there on clear, never at []', async () => {
    // A cached analysis so one load succeeds — otherwise "still undefined" would
    // prove nothing about `clearMemberships`.
    setEntry(['userMemberships', user.id], []);
    const { result } = renderHook(() => useUserMemberships({ targetTabId: 1 }));

    expect(result.current.memberships).toBeUndefined();

    await act(async () => {
      await result.current.loadMemberships(user);
    });
    // Read, and genuinely empty — the other half of the distinction.
    expect(result.current.memberships).toEqual([]);

    act(() => {
      result.current.clearMemberships();
    });
    expect(result.current.memberships).toBeUndefined();
  });
});

describe('membership rows are validated before they are analysed or cached (D-169)', () => {
  it('fails the load on a row that does not parse, and caches nothing', async () => {
    vi.mocked(getUserGroupsRequest).mockResolvedValueOnce({
      success: true,
      // A group with no profile: not a group this panel can name or classify.
      data: [{ group: { id: '00gFAKE0000000000001' } }],
    } as unknown as Awaited<ReturnType<typeof getUserGroupsRequest>>);
    const { result } = renderHook(() => useUserMemberships({ targetTabId: 1 }));

    await act(async () => {
      await result.current.loadMemberships(user);
    });

    expect(result.current.error).toBe(
      'Okta returned a group this panel could not read, so this user’s group list is incomplete.',
    );
    expect(result.current.memberships).toBeUndefined();
    expect(peek(['userMemberships', user.id])).toBeNull();
  });
});
