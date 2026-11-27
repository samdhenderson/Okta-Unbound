/**
 * Unit tests for `usePoliciesData` — the Auth Policies tab's load/cache pipeline.
 *
 * Pins the four behaviors the tab depends on: the read is scoped to
 * `ACCESS_POLICY`, a second load is served from the session entity cache, `force`
 * bypasses that cache, and a missing Okta tab reports an error instead of fetching.
 *
 * Plus `readState`, which is what lets the empty state say which of three things
 * an empty list means instead of printing two and letting the reader choose
 * (D-D). A refusal must not reach `onError` — it is a standing fact about the
 * role, not a transient failure — and must not reach the cache, or the next
 * reader is told the org is empty.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { OktaPolicyListItem } from '../../shared/schemas/okta';
import type { PolicyListResult } from './useOktaApi/policyOperations';

const policies: OktaPolicyListItem[] = [
  { id: 'rstFAKE000000000001', name: 'Any two factors', status: 'ACTIVE', type: 'ACCESS_POLICY' },
];

const api = vi.hoisted(() => ({
  listPolicies: vi.fn(async (): Promise<PolicyListResult> => ({ outcome: 'listed', policies: [] })),
  getPolicyRules: vi.fn(async () => []),
}));

vi.mock('./useOktaApi', () => ({ useOktaApi: () => api }));

import { usePoliciesData, AUTH_POLICY_TYPE, policiesCacheKey } from './usePoliciesData';

const ORIGIN = 'https://example.okta.com';
import { resetEntityCache, setEntry } from '../cache/entityCache';

const onError = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  resetEntityCache();
  api.listPolicies.mockResolvedValue({ outcome: 'listed', policies });
});

describe('usePoliciesData', () => {
  it('reports the cached entry fetch time when it paints from a cache hit', () => {
    // `lastFetchTime` belongs to the cache entry, not to this hook's own load
    // history, or a cache-seeded revisit reads as "never fetched".
    setEntry(policiesCacheKey(ORIGIN), policies);

    const { result } = renderHook(() =>
      usePoliciesData({ targetTabId: 1, oktaOrigin: ORIGIN, onError }),
    );

    expect(result.current.policies).toEqual(policies);
    expect(result.current.lastFetchTime).not.toBeNull();
    expect(api.listPolicies).not.toHaveBeenCalled();
  });

  it('never serves one org’s cached list to another org (D-168)', async () => {
    setEntry(policiesCacheKey(ORIGIN), policies);
    api.listPolicies.mockResolvedValue({ outcome: 'listed', policies: [] });

    const { result } = renderHook(() =>
      usePoliciesData({ targetTabId: 1, oktaOrigin: 'https://other.okta.com', onError }),
    );
    expect(result.current.policies).toEqual([]);
    expect(result.current.lastFetchTime).toBeNull();

    await act(async () => {
      await result.current.loadPolicies();
    });
    expect(api.listPolicies).toHaveBeenCalledTimes(1);
    expect(result.current.policies).toEqual([]);
  });

  it('loads ACCESS_POLICY policies and records the fetch time', async () => {
    const { result } = renderHook(() =>
      usePoliciesData({ targetTabId: 1, oktaOrigin: ORIGIN, onError }),
    );

    expect(result.current.policies).toEqual([]);
    expect(result.current.lastFetchTime).toBeNull();

    await act(async () => {
      await result.current.loadPolicies();
    });

    expect(api.listPolicies).toHaveBeenCalledWith(AUTH_POLICY_TYPE);
    expect(result.current.policies).toEqual(policies);
    expect(result.current.lastFetchTime).not.toBeNull();
    expect(result.current.isLoading).toBe(false);
    // The banner is cleared at the start of a successful load.
    expect(onError).toHaveBeenCalledWith('');
  });

  it('serves a second load from the entity cache without refetching', async () => {
    const { result } = renderHook(() =>
      usePoliciesData({ targetTabId: 1, oktaOrigin: ORIGIN, onError }),
    );

    await act(async () => {
      await result.current.loadPolicies();
    });
    await act(async () => {
      await result.current.loadPolicies();
    });

    expect(api.listPolicies).toHaveBeenCalledTimes(1);
    expect(result.current.policies).toEqual(policies);
  });

  it('bypasses the cache when forced', async () => {
    const { result } = renderHook(() =>
      usePoliciesData({ targetTabId: 1, oktaOrigin: ORIGIN, onError }),
    );

    await act(async () => {
      await result.current.loadPolicies();
    });
    await act(async () => {
      await result.current.loadPolicies(true);
    });

    expect(api.listPolicies).toHaveBeenCalledTimes(2);
  });

  it('reports a missing Okta tab instead of fetching', async () => {
    const { result } = renderHook(() => usePoliciesData({ onError }));

    await act(async () => {
      await result.current.loadPolicies();
    });

    expect(api.listPolicies).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith('No Okta tab connected');
    expect(result.current.policies).toEqual([]);
  });

  it('surfaces a rejected list read through onError', async () => {
    api.listPolicies.mockRejectedValue(new Error('scheduler unavailable'));
    const { result } = renderHook(() =>
      usePoliciesData({ targetTabId: 1, oktaOrigin: ORIGIN, onError }),
    );

    await act(async () => {
      await result.current.loadPolicies();
    });

    expect(onError).toHaveBeenCalledWith('scheduler unavailable');
    expect(result.current.isLoading).toBe(false);
  });

  describe('readState (D-D)', () => {
    it('starts unread, even when the cache seeded rows', () => {
      // A cache entry says what was read, not that this session confirmed it.
      setEntry(policiesCacheKey(ORIGIN), policies);

      const { result } = renderHook(() =>
        usePoliciesData({ targetTabId: 1, oktaOrigin: ORIGIN, onError }),
      );

      expect(result.current.readState).toBe('unread');
    });

    it('is listed once Okta answers, including when it answers with nothing', async () => {
      api.listPolicies.mockResolvedValue({ outcome: 'listed', policies: [] });
      const { result } = renderHook(() =>
        usePoliciesData({ targetTabId: 1, oktaOrigin: ORIGIN, onError }),
      );

      await act(async () => {
        await result.current.loadPolicies();
      });

      expect(result.current.readState).toBe('listed');
      expect(result.current.policies).toEqual([]);
    });

    it('is forbidden on a 403, and says nothing through the error banner', async () => {
      api.listPolicies.mockResolvedValue({ outcome: 'forbidden' });
      const { result } = renderHook(() =>
        usePoliciesData({ targetTabId: 1, oktaOrigin: ORIGIN, onError }),
      );

      await act(async () => {
        await result.current.loadPolicies();
      });

      expect(result.current.readState).toBe('forbidden');
      expect(result.current.policies).toEqual([]);
      // `''` is the clear-the-banner call every load makes; a refusal adds nothing.
      expect(onError).not.toHaveBeenCalledWith(expect.stringContaining('olic'));
    });

    it('does not cache a refusal, so a widened role is picked up on the next load', async () => {
      api.listPolicies.mockResolvedValue({ outcome: 'forbidden' });
      const { result } = renderHook(() =>
        usePoliciesData({ targetTabId: 1, oktaOrigin: ORIGIN, onError }),
      );

      await act(async () => {
        await result.current.loadPolicies();
      });
      expect(result.current.readState).toBe('forbidden');

      api.listPolicies.mockResolvedValue({ outcome: 'listed', policies });
      await act(async () => {
        await result.current.loadPolicies();
      });

      expect(api.listPolicies).toHaveBeenCalledTimes(2);
      expect(result.current.readState).toBe('listed');
      expect(result.current.policies).toEqual(policies);
    });

    it('stays unread on a non-403 failure, which does reach the error banner', async () => {
      api.listPolicies.mockResolvedValue({
        outcome: 'failed',
        message: 'Bad gateway',
        failure: { code: 'server', status: 502 },
      });
      const { result } = renderHook(() =>
        usePoliciesData({ targetTabId: 1, oktaOrigin: ORIGIN, onError }),
      );

      await act(async () => {
        await result.current.loadPolicies();
      });

      expect(result.current.readState).toBe('unread');
      expect(onError).toHaveBeenCalledWith('Bad gateway');
      expect(result.current.loadFailure).toEqual({ code: 'server', status: 502 });
    });
  });
});
