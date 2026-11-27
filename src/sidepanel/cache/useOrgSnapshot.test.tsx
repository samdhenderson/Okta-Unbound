/**
 * Tests for `useOrgSnapshot` over the shared `snapshotReader`: how many IndexedDB
 * reads a page of the background's walk costs, however many hooks are mounted.
 *
 * - N mounts of one collection share one read on mount and one per broadcast;
 * - a burst of broadcasts coalesces, and one landing mid-read queues one trailing read;
 * - a mount joining a reader that has already read paints with no read of its own;
 * - the last unmount removes the one broadcast listener.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useOrgSnapshot } from './useOrgSnapshot';

// `idb` faked with a Map, as `useGroupsLoader.test.tsx` does. `getAllFromIndex` is
// the instrument: the row read every repaint costs. The `gate` holds a read open.
const { fakeDB, idbTables, readSpy, gate } = await vi.hoisted(async () => {
  const { vi: hoistedVi } = await import('vitest');
  const { createFakeIdb } = await import('@/test/factories/idb');
  const { fakeDB: baseDB, tables: idbTables } = createFakeIdb();
  const gate = { held: false, waited: Promise.resolve(), release: () => {} };
  const readSpy = hoistedVi.fn(async (name: string, index: string, origin: string) => {
    if (gate.held) await gate.waited;
    return baseDB.getAllFromIndex(name, index, origin);
  });
  return { fakeDB: { ...baseDB, getAllFromIndex: readSpy }, idbTables, readSpy, gate };
});

vi.mock('idb', () => ({ openDB: vi.fn(async () => fakeDB) }));

type Sender = { id?: string; tab?: { id: number } };
type Listener = (message: unknown, sender?: Sender) => void;

/** This extension's id in the fake; the background's broadcasts carry it. */
const SELF_ID = 'extFAKEself';
const listeners = new Set<Listener>();

globalThis.chrome = {
  ...globalThis.chrome,
  runtime: {
    ...globalThis.chrome.runtime,
    id: SELF_ID,
    sendMessage: vi.fn(),
    onMessage: {
      ...globalThis.chrome.runtime.onMessage,
      addListener: (fn: Listener) => listeners.add(fn),
      removeListener: (fn: Listener) => listeners.delete(fn),
    },
  },
} as unknown as typeof chrome;

const ORIGIN = 'https://x.okta.com';

function seedGroups(ids: string[]): void {
  const table = new Map<string, unknown>();
  for (const id of ids) {
    table.set(`${ORIGIN}::${id}`, { origin: ORIGIN, id, entity: { id }, syncedAt: 1 });
  }
  idbTables.set('groups', table);
}

/** Deliver a broadcast, by default as the background (this extension, no tab) sends it. */
function broadcast(collection = 'groups', sender: Sender = { id: SELF_ID }): void {
  for (const listener of [...listeners]) {
    listener({ action: 'snapshotUpdated', origin: ORIGIN, collection, loaded: 1 }, sender);
  }
}

/** Row reads issued for one collection so far. */
const readsOf = (collection: string): number =>
  readSpy.mock.calls.filter((call) => call[0] === collection).length;

/** Let any frame-scheduled read start and settle. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

/** Mount `count` independent hooks on the groups collection. */
function mountGroups(count: number) {
  return Array.from({ length: count }, () =>
    renderHook(() => useOrgSnapshot<{ id: string }>('groups', ORIGIN, 1)),
  );
}

beforeEach(() => {
  readSpy.mockClear();
  idbTables.clear();
  gate.held = false;
  gate.waited = Promise.resolve();
});

describe('useOrgSnapshot shared reader', () => {
  it('serves N mounts of one collection from one read, and one more per broadcast', async () => {
    seedGroups(['g1']);
    const hooks = mountGroups(3);
    for (const { result } of hooks) {
      await waitFor(() => expect(result.current.rows).toHaveLength(1));
    }
    expect(readsOf('groups')).toBe(1);

    seedGroups(['g1', 'g2']);
    act(() => broadcast());
    for (const { result } of hooks) {
      await waitFor(() => expect(result.current.rows).toHaveLength(2));
    }
    await settle();
    // Was one read per mounted hook per page.
    expect(readsOf('groups')).toBe(2);
  });

  it('coalesces a burst of broadcasts into one read', async () => {
    seedGroups(['g1']);
    const [{ result }] = mountGroups(2);
    await waitFor(() => expect(result.current.isReading).toBe(false));
    readSpy.mockClear();

    seedGroups(['g1', 'g2', 'g3']);
    act(() => {
      for (let page = 0; page < 5; page++) broadcast();
    });
    await waitFor(() => expect(result.current.rows).toHaveLength(3));
    await settle();

    expect(readsOf('groups')).toBe(1);
  });

  it('queues exactly one trailing read for broadcasts landing mid-read', async () => {
    seedGroups(['g1']);
    const [{ result }] = mountGroups(2);
    await waitFor(() => expect(result.current.isReading).toBe(false));
    readSpy.mockClear();

    gate.held = true;
    gate.waited = new Promise<void>((resolve) => {
      gate.release = resolve;
    });
    act(() => broadcast());
    await waitFor(() => expect(readsOf('groups')).toBe(1));

    // Three more pages land while that read is held open.
    seedGroups(['g1', 'g2']);
    act(() => {
      broadcast();
      broadcast();
      broadcast();
    });
    await settle();
    expect(readsOf('groups')).toBe(1);

    gate.held = false;
    await act(async () => gate.release());
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    await settle();

    // The held read plus one trailing read for all three pages behind it.
    expect(readsOf('groups')).toBe(2);
  });

  it('paints a late mount from the reader already in hand, with no read of its own', async () => {
    seedGroups(['g1', 'g2']);
    const [first] = mountGroups(1);
    await waitFor(() => expect(first.result.current.rows).toHaveLength(2));

    const [late] = mountGroups(1);

    expect(late.result.current.isReading).toBe(false);
    expect(late.result.current.rows).toHaveLength(2);
    expect(readsOf('groups')).toBe(1);
  });

  it('ignores a broadcast for another collection', async () => {
    seedGroups(['g1']);
    const [{ result }] = mountGroups(1);
    await waitFor(() => expect(result.current.isReading).toBe(false));

    act(() => broadcast('apps'));
    await settle();

    expect(readsOf('groups')).toBe(1);
  });

  it('ignores a broadcast from another extension or from a tab', async () => {
    seedGroups(['g1']);
    const [{ result }] = mountGroups(1);
    await waitFor(() => expect(result.current.isReading).toBe(false));

    seedGroups(['g1', 'g2']);
    act(() => {
      broadcast('groups', { id: 'extFAKEforeign' });
      broadcast('groups', {});
      broadcast('groups', { id: SELF_ID, tab: { id: 7 } });
    });
    await settle();

    expect(readsOf('groups')).toBe(1);
    expect(result.current.rows).toHaveLength(1);

    // Non-vacuous: the same broadcast from the background does repaint.
    act(() => broadcast());
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
  });

  it('removes its one broadcast listener when the last mount leaves', async () => {
    seedGroups(['g1']);
    const hooks = [...mountGroups(2), renderHook(() => useOrgSnapshot('rules', ORIGIN, 1))];
    await waitFor(() => expect(hooks[0].result.current.isReading).toBe(false));
    expect(listeners.size).toBe(1);

    for (const { unmount } of hooks) unmount();

    expect(listeners.size).toBe(0);
  });

  it('reads nothing and reports nothing pending without an org', () => {
    const { result } = renderHook(() => useOrgSnapshot('groups', null, 1));

    expect(result.current.isReading).toBe(false);
    expect(result.current.rows).toEqual([]);
    expect(readSpy).not.toHaveBeenCalled();
  });
});

describe('useOrgSnapshot sync failure', () => {
  it('derives the reason from its own collection’s outcome status, never the message', async () => {
    vi.mocked(chrome.runtime.sendMessage).mockResolvedValueOnce({
      success: false,
      error: 'errorSummary: You do not have permission',
      outcomes: [
        { collection: 'groups', status: 403 },
        { collection: 'apps', status: 200 },
      ],
    } as never);
    const { result } = renderHook(() => useOrgSnapshot<{ id: string }>('groups', ORIGIN, 1));

    await act(async () => {
      await result.current.sync(true);
    });

    expect(result.current.failure).toEqual({ code: 'forbidden' });
  });

  it('clears the reason when a later sync succeeds', async () => {
    vi.mocked(chrome.runtime.sendMessage)
      .mockResolvedValueOnce({ success: false, outcomes: [] } as never)
      .mockResolvedValueOnce({ success: true, outcomes: [] } as never);
    const { result } = renderHook(() => useOrgSnapshot<{ id: string }>('groups', ORIGIN, 1));

    await act(async () => {
      await result.current.sync();
    });
    expect(result.current.failure).toEqual({ code: 'unreported' });

    await act(async () => {
      await result.current.sync();
    });
    await waitFor(() => expect(result.current.failure).toBeNull());
  });
});
