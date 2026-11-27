/**
 * @module sidepanel/components/apps/profiles/useAssignmentProfiles.test
 * @description The Profiles pane's state machine against a fake client: the
 * preflight waits for the pane, a stopped or failed scan carries no result, a
 * completed one is analysed (or withheld whole), a scan already in the cache is
 * shown without spending the walk again, and a write marks the result stale.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { resetEntityCache, setEntry } from '../../../cache/entityCache';
import { cacheKeys } from '../../../cache/keys';
import { NO_HTTP_STATUS } from '@/shared/scheduler/requestResult';
import {
  DISAGREEING_SCAN,
  PROFILES_APP,
  PROFILES_ATTRIBUTES,
  PROFILES_COST,
  PROFILES_SCAN,
  resolveProfilesGroupType,
} from './profiles.fixtures';
import { useAssignmentProfiles, type AssignmentProfilesApi } from './useAssignmentProfiles';

const READY = {
  kind: 'ready' as const,
  attributes: PROFILES_ATTRIBUTES,
  counts: { users: 25_000, groups: 9 },
  cost: PROFILES_COST,
};

function fakeApi(over: Partial<AssignmentProfilesApi> = {}): AssignmentProfilesApi {
  return {
    prepareAssignmentScan: vi.fn(async () => READY),
    scanAssignmentProfiles: vi.fn(async () => ({ kind: 'complete' as const, data: PROFILES_SCAN })),
    ...over,
  } as AssignmentProfilesApi;
}

function mount(api: AssignmentProfilesApi, ready = true) {
  return renderHook(
    (props: { ready: boolean }) =>
      useAssignmentProfiles({
        appId: PROFILES_APP.id,
        api,
        ready: props.ready,
        typeOf: resolveProfilesGroupType,
      }),
    { initialProps: { ready } },
  );
}

beforeEach(() => resetEntityCache());

describe('useAssignmentProfiles', () => {
  it('reads nothing until the pane is on screen, then offers the scan with its cost', async () => {
    const api = fakeApi();
    const { result, rerender } = mount(api, false);
    expect(result.current.state.kind).toBe('idle');
    expect(api.prepareAssignmentScan).not.toHaveBeenCalled();

    rerender({ ready: true });
    await waitFor(() => expect(result.current.state.kind).toBe('offer'));
    expect(api.prepareAssignmentScan).toHaveBeenCalledTimes(1);
    expect(api.scanAssignmentProfiles).not.toHaveBeenCalled();
    expect(result.current.results).toBeNull();
  });

  it('shows nothing from a stopped scan', async () => {
    const api = fakeApi({
      scanAssignmentProfiles: vi.fn(async () => ({ kind: 'cancelled' as const })),
    });
    const { result } = mount(api);
    await waitFor(() => expect(result.current.state.kind).toBe('offer'));
    act(() => result.current.scan());
    await waitFor(() => expect(result.current.state.kind).toBe('stopped'));
    expect(result.current.results).toBeNull();
    expect(result.current.state).not.toHaveProperty('data');
  });

  it('shows nothing from a failed scan, naming the step', async () => {
    const api = fakeApi({
      scanAssignmentProfiles: vi.fn(async () => ({
        kind: 'failed' as const,
        step: 'memberships' as const,
        status: NO_HTTP_STATUS,
      })),
    });
    const { result } = mount(api);
    await waitFor(() => expect(result.current.state.kind).toBe('offer'));
    act(() => result.current.scan());
    await waitFor(() => expect(result.current.state.kind).toBe('scan-failed'));
    expect(result.current.state).toMatchObject({ step: 'memberships' });
    expect(result.current.results).toBeNull();
  });

  it('passes the counts to the walk, reports progress, and analyses a completed scan', async () => {
    let report:
      ((progress: { step: 'user-assignments'; done: number; total: number }) => void) | undefined;
    let finish: (() => void) | undefined;
    const api = fakeApi({
      scanAssignmentProfiles: vi.fn(
        (_appId: string, _attributes: unknown, options?: { onProgress?: unknown }) =>
          new Promise<{ kind: 'complete'; data: typeof PROFILES_SCAN }>((resolve) => {
            report = options?.onProgress as typeof report;
            finish = () => resolve({ kind: 'complete', data: PROFILES_SCAN });
          }),
      ),
    });
    const { result } = mount(api);
    await waitFor(() => expect(result.current.state.kind).toBe('offer'));
    act(() => result.current.scan());
    expect(result.current.state.kind).toBe('scanning');
    expect(api.scanAssignmentProfiles).toHaveBeenCalledWith(
      PROFILES_APP.id,
      PROFILES_ATTRIBUTES,
      expect.objectContaining({ counts: READY.counts, force: false }),
    );
    act(() => report?.({ step: 'user-assignments', done: 3, total: 126 }));
    expect(result.current.state).toMatchObject({ progress: { done: 3, total: 126 } });

    await act(async () => finish?.());
    expect(result.current.state.kind).toBe('results');
    expect(result.current.results?.kind).toBe('asserted');
  });

  it('withholds every match when the model disagrees with Okta', async () => {
    const api = fakeApi({
      scanAssignmentProfiles: vi.fn(async () => ({
        kind: 'complete' as const,
        data: DISAGREEING_SCAN,
      })),
    });
    const { result } = mount(api);
    await waitFor(() => expect(result.current.state.kind).toBe('offer'));
    act(() => result.current.scan());
    await waitFor(() => expect(result.current.state.kind).toBe('results'));
    expect(result.current.results).toMatchObject({
      kind: 'withheld',
      reason: { code: 'self-check-disagreed' },
    });
  });

  it('shows a scan the cache already holds, without walking again', async () => {
    setEntry(cacheKeys.assignmentProfileScan(PROFILES_APP.id), PROFILES_SCAN);
    const api = fakeApi();
    const { result } = mount(api);
    await waitFor(() => expect(result.current.state.kind).toBe('results'));
    expect(api.scanAssignmentProfiles).not.toHaveBeenCalled();
  });

  it('rescans past the cache, and marks a result stale after a write', async () => {
    const api = fakeApi();
    const { result } = mount(api);
    await waitFor(() => expect(result.current.state.kind).toBe('offer'));
    act(() => result.current.scan());
    await waitFor(() => expect(result.current.state.kind).toBe('results'));

    act(() => result.current.markStale());
    expect(result.current.state).toMatchObject({ kind: 'results', stale: true });

    act(() => result.current.rescan());
    expect(api.scanAssignmentProfiles).toHaveBeenLastCalledWith(
      PROFILES_APP.id,
      PROFILES_ATTRIBUTES,
      expect.objectContaining({ force: true }),
    );
    await waitFor(() =>
      expect(result.current.state).toMatchObject({ kind: 'results', stale: false }),
    );
  });

  it('drops the cached scan on a write, so a remount offers a fresh scan', async () => {
    setEntry(cacheKeys.assignmentProfileScan(PROFILES_APP.id), PROFILES_SCAN);
    const first = mount(fakeApi());
    await waitFor(() => expect(first.result.current.state.kind).toBe('results'));
    act(() => first.result.current.markStale());
    first.unmount();

    const second = mount(fakeApi());
    await waitFor(() => expect(second.result.current.state.kind).toBe('offer'));
  });

  it('says nothing is comparable, and spends no walk', async () => {
    const api = fakeApi({
      prepareAssignmentScan: vi.fn(async () => ({
        kind: 'nothing-comparable' as const,
        attributes: { included: [], excluded: PROFILES_ATTRIBUTES.excluded },
      })),
    });
    const { result } = mount(api);
    await waitFor(() => expect(result.current.state.kind).toBe('nothing-comparable'));
    act(() => result.current.scan());
    expect(api.scanAssignmentProfiles).not.toHaveBeenCalled();
  });
});
