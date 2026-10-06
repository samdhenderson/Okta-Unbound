/**
 * Tests for useSnapshotTopUp — what a visit to Home costs the org snapshot:
 * nothing when it is fresh, one cheap top-up per mount when it is not, and
 * nothing at all from a hidden tab or without an Okta tab.
 *
 * Retargeted from the deleted `useOrgFigures` suite, whose top-up this hook
 * now owns; the cases are those cases. The snapshot handles are stubs.
 * `useOrgSnapshot`'s own reads, broadcasts and sync ladder have their own
 * subject.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useSnapshotTopUp, SNAPSHOT_TOP_UP_MAX_AGE_MS } from './useSnapshotTopUp';
import type { OrgEntityIndex } from './useOrgEntityIndex';

const NOW = 1_800_000_000_000;

interface StubOptions {
  lastFullWalkAt?: number | null;
  isReading?: boolean;
  complete?: boolean;
  ruleStatuses?: Array<'ACTIVE' | 'INACTIVE'>;
  /** HTTP status of the collection's last sync attempt (D-068). */
  status?: number | null;
  /** Overrides applied to the rules handle only, so one collection can lag. */
  rulesOver?: Partial<StubOptions>;
}

let syncs: { collection: string; force: boolean }[] = [];

/** A snapshot handle with a recording `sync`. */
function stub(
  collection: string,
  rows: unknown[],
  options: StubOptions,
  records: { id: string }[] = [],
) {
  const { lastFullWalkAt = NOW, isReading = false, complete = true, status = null } = options;
  return {
    rows,
    records,
    isReading,
    complete,
    lastFullWalkAt,
    isSyncing: false,
    error: null,
    status,
    sync: vi.fn(async (force = false) => {
      syncs.push({ collection, force });
      return null;
    }),
  };
}

/**
 * Two groups: one with a member, one empty. One rule feeds `g1` and nothing
 * feeds `g2`, so `empty` and `no rules` are both 1 and are not the same group —
 * a stub where they coincided could not tell the two joins apart.
 */
function makeIndex(options: StubOptions = {}): OrgEntityIndex {
  const rules = (options.ruleStatuses ?? ['ACTIVE', 'INACTIVE', 'INACTIVE']).map((status, i) => ({
    id: `0prFAKE000000000000${i}`,
    status,
    actions: i === 0 ? { assignUserToGroups: { groupIds: ['g1'] } } : undefined,
  }));
  const groups = [
    { id: 'g1', _embedded: { stats: { usersCount: 7 } } },
    { id: 'g2', _embedded: { stats: { usersCount: 0 } } },
  ];
  // One active push app with an assignment stored, one with none (the finding),
  // and one plain app that is deactivated.
  const apps = [
    { id: 'a1', status: 'ACTIVE', features: ['GROUP_PUSH'] },
    { id: 'a2', status: 'ACTIVE', features: ['GROUP_PUSH'] },
    { id: 'a3', status: 'INACTIVE' },
  ];
  return {
    lookup: () => ({ status: 'unknown' }),
    isAuthoritative: () => true,
    origin: 'https://example.okta.com',
    groups: stub('groups', groups, options),
    rules: stub('rules', rules, { ...options, ...options.rulesOver }),
    apps: stub('apps', apps, options),
    appGroups: stub('appGroups', [], options, [{ id: 'a1::g1' }]),
  } as unknown as OrgEntityIndex;
}

/**
 * Render through the real lifecycle: one commit while the snapshot reads are in flight,
 * then the settled one. `useOrgSnapshot` starts at `isReading: false` and flips it true
 * in its own mount effect, so the first commit looks settled and never walked — the
 * exact shape of a cold org.
 */
const render = (index: OrgEntityIndex, over: { enabled?: boolean; connected?: boolean } = {}) => {
  const reading = { ...index, groups: { ...index.groups, isReading: true } } as OrgEntityIndex;
  const view = renderHook(
    (props: { index: OrgEntityIndex }) =>
      useSnapshotTopUp({
        index: props.index,
        enabled: over.enabled ?? true,
        connected: over.connected ?? true,
      }),
    { initialProps: { index: reading } },
  );
  view.rerender({ index });
  return view;
};

describe('useSnapshotTopUp', () => {
  beforeEach(() => {
    syncs = [];
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
  });

  it('spends nothing when the snapshot is fresh', async () => {
    // The point of the age floor: a reader flicking between tabs must not buy a
    // drift check every time they pass through Home.
    render(makeIndex({ lastFullWalkAt: NOW - 1000 }));
    await waitFor(() => expect(syncs).toEqual([]));
  });

  it('tops up with ONE sync when they are older than the floor', async () => {
    render(makeIndex({ lastFullWalkAt: NOW - SNAPSHOT_TOP_UP_MAX_AGE_MS - 1 }));
    await waitFor(() => expect(syncs).toHaveLength(1));
    // One, not one per collection: `syncSnapshot` is org-wide and walks every
    // collection, so four calls would be four messages answered by one run.
    expect(syncs).toEqual([{ collection: 'groups', force: false }]);
  });

  it('tops up when a collection has never been walked', async () => {
    render(makeIndex({ lastFullWalkAt: null, complete: false }));
    await waitFor(() => expect(syncs).toHaveLength(1));
  });

  it('tops up at most once per mount, across activations', async () => {
    // Tabs stay mounted: leaving Home and coming back must not re-arm it.
    const index = makeIndex({ lastFullWalkAt: null, complete: false });
    const reading = { ...index, groups: { ...index.groups, isReading: true } } as OrgEntityIndex;
    const { rerender } = renderHook(
      (props: { index: OrgEntityIndex; enabled: boolean }) =>
        useSnapshotTopUp({ index: props.index, enabled: props.enabled, connected: true }),
      { initialProps: { index: reading, enabled: true } },
    );
    rerender({ index, enabled: true });
    await waitFor(() => expect(syncs).toHaveLength(1));
    rerender({ index, enabled: false });
    rerender({ index, enabled: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(syncs).toHaveLength(1);
  });

  it('spends nothing from a hidden tab', async () => {
    // Tabs stay mounted; a tab nobody is looking at drives no org-wide traffic.
    render(makeIndex({ lastFullWalkAt: null, complete: false }), { enabled: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(syncs).toEqual([]);
  });

  it('spends nothing with no Okta tab connected', async () => {
    render(makeIndex({ lastFullWalkAt: null, complete: false }), { connected: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(syncs).toEqual([]);
  });

  it('does not decide on the age while the read is still in flight', async () => {
    // Deciding before the stamp is known would top up a snapshot that turns out
    // to be minutes old.
    const index = makeIndex({ isReading: true, lastFullWalkAt: null });
    renderHook(() => useSnapshotTopUp({ index, enabled: true, connected: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(syncs).toEqual([]);
  });

  it('does not top up on the first commit, before any read has started', async () => {
    // The sequence `useOrgSnapshot` produces for a warm org: it holds
    // `isReading: false` and `lastFullWalkAt: null` until its mount effect runs, so the
    // opening commit is indistinguishable from a cold org and must not be acted on.
    const beforeRead = makeIndex({ lastFullWalkAt: null, complete: false });
    const reading = {
      ...beforeRead,
      groups: { ...beforeRead.groups, isReading: true },
    } as OrgEntityIndex;
    const settled = makeIndex({ lastFullWalkAt: NOW - 1000 });

    const { rerender } = renderHook(
      (props: { index: OrgEntityIndex }) =>
        useSnapshotTopUp({ index: props.index, enabled: true, connected: true }),
      { initialProps: { index: beforeRead } },
    );
    rerender({ index: reading });
    rerender({ index: settled });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(syncs).toEqual([]);
  });

  it('tops up when only the rules are stale', async () => {
    render(makeIndex({ rulesOver: { lastFullWalkAt: NOW - SNAPSHOT_TOP_UP_MAX_AGE_MS - 1 } }));
    await waitFor(() => expect(syncs).toHaveLength(1));
  });
});
