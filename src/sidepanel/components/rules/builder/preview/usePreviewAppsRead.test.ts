/*
 * usePreviewAppsRead: the full app list per target group is offered with a quote
 * naming one app-assignment walk per unread group, read only when pressed and
 * only while active, inside one runOperation; a group's list is held only whole;
 * a failed group keeps the offer. Fakes only (`00gFAKE…`, `0oaFAKE…`).
 */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { makeFakeCore, sequentialRunOperation } from '../../../../../test/factories/coreApi';
import { OperationCancelledError } from '../../../../../shared/scheduler/cancellation';
import type { RequestResult } from '../../../../../shared/scheduler/types';
import type { CoreApi } from '../../../../hooks/useOktaApi/core';
import { usePreviewAppsRead } from './usePreviewAppsRead';

const ORIGIN = 'https://example.okta.com';
const G1 = '00gFAKE0000000000001';
const G2 = '00gFAKE0000000000002';

const app = (n: number, label = `App ${n}`) => ({
  id: `0oaFAKE${String(n).padStart(13, '0')}`,
  name: 'fake_app',
  label,
  status: 'ACTIVE',
});

function reply(data: unknown, link?: string): RequestResult {
  return { success: true, data, headers: link ? { link } : {} } as RequestResult;
}

function setup(
  serve: (url: string) => Promise<RequestResult>,
  props: Partial<Parameters<typeof usePreviewAppsRead>[0]> = {},
) {
  const makeApiRequest = vi.fn(serve);
  const runOperation = sequentialRunOperation();
  const api = makeFakeCore({
    makeApiRequest: makeApiRequest as unknown as CoreApi['makeApiRequest'],
    runOperation,
  });
  const view = renderHook((p: Parameters<typeof usePreviewAppsRead>[0]) => usePreviewAppsRead(p), {
    initialProps: {
      api,
      targetGroupIds: [G1, G2],
      isActive: true,
      oktaOrigin: ORIGIN as string | null,
      ...props,
    },
  });
  return { ...view, makeApiRequest, runOperation, api };
}

describe('usePreviewAppsRead', () => {
  it('offers the read with a quote naming one walk per target group, and reads nothing unasked', () => {
    const { result, makeApiRequest } = setup(async () => reply([]));
    expect(result.current.view).toEqual({
      kind: 'offer',
      quote: { requests: 0, walks: [{ count: 2, kind: 'app-assignment' }], writes: 0 },
      retry: false,
    });
    expect(result.current.read.size).toBe(0);
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it('offers nothing with no target group or no Okta tab', () => {
    expect(setup(async () => reply([]), { targetGroupIds: [] }).result.current.view).toEqual({
      kind: 'none',
    });
    expect(setup(async () => reply([]), { api: null }).result.current.view).toEqual({
      kind: 'none',
    });
  });

  it('reads every page of every group in one runOperation and lists every assigned app', async () => {
    const serve = async (url: string) => {
      if (url.startsWith(`/api/v1/groups/${G1}/apps`)) {
        return url.includes('after=p1')
          ? reply([app(2)])
          : reply([app(1)], `<${ORIGIN}/api/v1/groups/${G1}/apps?after=p1&limit=200>; rel="next"`);
      }
      return reply([]);
    };
    const { result, makeApiRequest, runOperation } = setup(serve);
    await act(() => result.current.start());

    expect(runOperation).toHaveBeenCalledTimes(1);
    expect(runOperation.mock.calls[0][1]).toEqual([G1, G2]);
    expect(makeApiRequest.mock.calls[0][0]).toBe(`/api/v1/groups/${G1}/apps?limit=200`);
    expect(makeApiRequest.mock.calls.map(([url]) => url)).toHaveLength(3);
    expect(result.current.read.get(G1)).toEqual([
      { id: app(1).id, name: 'App 1' },
      { id: app(2).id, name: 'App 2' },
    ]);
    // A read that found nothing is an empty list, not an absent one.
    expect(result.current.read.get(G2)).toEqual([]);
    expect(result.current.view).toEqual({ kind: 'done' });
  });

  it('holds no list for a group whose read failed, and offers a retry for it alone', async () => {
    const serve = async (url: string) =>
      url.startsWith(`/api/v1/groups/${G2}/`)
        ? ({ success: false, error: 'boom' } as unknown as RequestResult)
        : reply([app(1)]);
    const { result } = setup(serve);
    await act(() => result.current.start());

    expect(result.current.read.has(G1)).toBe(true);
    expect(result.current.read.has(G2)).toBe(false);
    expect(result.current.view).toEqual({
      kind: 'offer',
      quote: { requests: 0, walks: [{ count: 1, kind: 'app-assignment' }], writes: 0 },
      retry: true,
    });
  });

  it('does not offer a retry for a group added after a successful read (I-059)', async () => {
    const { result, rerender, api } = setup(async () => reply([app(1)]), { targetGroupIds: [G1] });
    await act(() => result.current.start());
    expect(result.current.view).toEqual({ kind: 'done' });

    // G2 was never tried: the offer is the first read for it, not a retry.
    rerender({ api, targetGroupIds: [G1, G2], isActive: true, oktaOrigin: ORIGIN });
    expect(result.current.view).toMatchObject({ kind: 'offer', retry: false });
  });

  it('keeps the retry while a failed group is still wanted, and drops it when that group is not', async () => {
    const serve = async (url: string) =>
      url.startsWith(`/api/v1/groups/${G2}/`)
        ? ({ success: false, error: 'boom' } as unknown as RequestResult)
        : reply([app(1)]);
    const { result, rerender, api } = setup(serve);
    await act(() => result.current.start());
    expect(result.current.view).toMatchObject({ kind: 'offer', retry: true });

    const G3 = '00gFAKE0000000000003';
    rerender({ api, targetGroupIds: [G1, G2, G3], isActive: true, oktaOrigin: ORIGIN });
    expect(result.current.view).toMatchObject({ kind: 'offer', retry: true });

    // The failed group leaves the rule; only never-tried G3 is unread.
    rerender({ api, targetGroupIds: [G1, G3], isActive: true, oktaOrigin: ORIGIN });
    expect(result.current.view).toMatchObject({ kind: 'offer', retry: false });
  });

  it('issues no further request after Cancel, though each leg swallows its own error', async () => {
    let cancelled = false;
    const { result, makeApiRequest, api } = setup(async () => {
      cancelled = true;
      return reply([app(1)]);
    });
    (api.checkCancelled as ReturnType<typeof vi.fn>).mockImplementation(() => {
      if (cancelled) throw new OperationCancelledError();
    });
    await act(() => result.current.start());

    // G1's one request went out; G2's leg hit Cancel before issuing any.
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
    expect(result.current.read.has(G1)).toBe(true);
    expect(result.current.read.has(G2)).toBe(false);
  });

  it('commits nothing when the rung goes inactive mid-read', async () => {
    let release: (value: RequestResult) => void = () => undefined;
    const { result, rerender, api } = setup(
      () => new Promise<RequestResult>((resolve) => (release = resolve)),
    );
    let started: Promise<void> = Promise.resolve();
    act(() => {
      started = result.current.start();
    });
    rerender({ api, targetGroupIds: [G1, G2], isActive: false, oktaOrigin: ORIGIN });
    await act(async () => {
      release(reply([app(1)]));
      await started;
    });
    expect(result.current.read.size).toBe(0);
    expect(result.current.view.kind).toBe('offer');
    expect(result.current.view).toMatchObject({ retry: false });
  });

  it('holds no list for a group when a row failed validation', async () => {
    const { result } = setup(async () => reply([app(1), { label: 'no id' }]));
    await act(() => result.current.start());
    expect(result.current.read.size).toBe(0);
    expect(result.current.view.kind).toBe('offer');
  });

  it('reads nothing while the rung is inactive', async () => {
    const { result, makeApiRequest } = setup(async () => reply([]), { isActive: false });
    await act(() => result.current.start());
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it('drops what was read when the org changes', async () => {
    const { result, rerender } = setup(async () => reply([app(1)]));
    await act(() => result.current.start());
    expect(result.current.read.size).toBe(2);
    rerender({
      api: null,
      targetGroupIds: [G1, G2],
      isActive: true,
      oktaOrigin: 'https://other.okta.com',
    });
    expect(result.current.read.size).toBe(0);
  });
});
