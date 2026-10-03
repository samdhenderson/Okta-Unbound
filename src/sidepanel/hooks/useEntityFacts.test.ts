/**
 * Tests for the selected pin's read: nothing is read while Home is off screen,
 * a cached read costs nothing, Refresh reads again, and a failed read is
 * reported as failed rather than as an answer.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { resetEntityCache } from '../cache/entityCache';
import type { EntityFactsApi } from '../entityFacts/entityFacts';
import type { RequestResult } from '../../shared/scheduler/types';
import { useEntityFacts } from './useEntityFacts';

const ORIGIN = 'https://example.okta.com';
const GROUP = { kind: 'group' as const, id: '00gFAKE0000000000001' };
const BODY = {
  id: GROUP.id,
  profile: { name: 'Engineering' },
  _embedded: { stats: { usersCount: 3 } },
};

const apiWith = (result: RequestResult) => {
  const makeApiRequest = vi.fn(async () => result);
  return { api: { makeApiRequest } as unknown as EntityFactsApi, makeApiRequest };
};
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

beforeEach(() => resetEntityCache());

describe('useEntityFacts', () => {
  it('reads nothing while disabled', async () => {
    const { api, makeApiRequest } = apiWith({ success: true, status: 200, data: BODY });
    const { result } = renderHook(() => useEntityFacts(api, ORIGIN, GROUP, false));
    await flush();
    expect(makeApiRequest).not.toHaveBeenCalled();
    expect(result.current.lookup).toBeNull();
    expect(result.current.readAt).toBeNull();
  });

  it('reads the selected pin once, then serves it from the cache', async () => {
    const { api, makeApiRequest } = apiWith({ success: true, status: 200, data: BODY });
    const first = renderHook(() => useEntityFacts(api, ORIGIN, GROUP, true));
    await waitFor(() => expect(first.result.current.lookup?.kind).toBe('found'));
    expect(first.result.current.readAt).toEqual(expect.any(Number));
    first.unmount();

    const second = renderHook(() => useEntityFacts(api, ORIGIN, GROUP, true));
    expect(second.result.current.lookup?.kind).toBe('found');
    await flush();
    expect(makeApiRequest).toHaveBeenCalledTimes(1);

    act(() => second.result.current.refresh());
    await waitFor(() => expect(makeApiRequest).toHaveBeenCalledTimes(2));
  });

  it('reports a failed read as failed, with no answer', async () => {
    const { api } = apiWith({ success: false, status: 500 });
    const { result } = renderHook(() => useEntityFacts(api, ORIGIN, GROUP, true));
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.lookup).toBeNull();
  });

  it('never serves one org’s answer for another org', async () => {
    const missing = apiWith({ success: false, status: 404 });
    const elsewhere = renderHook(() =>
      useEntityFacts(missing.api, 'https://other.okta.com', GROUP, true),
    );
    await waitFor(() => expect(elsewhere.result.current.lookup?.kind).toBe('missing'));

    const { api } = apiWith({ success: true, status: 200, data: BODY });
    const home = renderHook(() => useEntityFacts(api, ORIGIN, GROUP, true));
    await waitFor(() => expect(home.result.current.lookup?.kind).toBe('found'));
  });

  it('shows nothing with no pin selected', async () => {
    const { api, makeApiRequest } = apiWith({ success: true, status: 200, data: BODY });
    const { result } = renderHook(() => useEntityFacts(api, ORIGIN, null, true));
    await flush();
    expect(makeApiRequest).not.toHaveBeenCalled();
    expect(result.current.lookup).toBeNull();
  });
});
