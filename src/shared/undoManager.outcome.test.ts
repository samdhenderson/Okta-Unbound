/**
 * @module shared/undoManager.outcome.test
 * @description A finished run's outcome kept with its History run: ids and
 * reason codes only, bounded, validated on write and on read, and gone with its
 * run when the run cap evicts it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { attachRunOutcome, getUndoHistory, logBulkRemoveAction, newRunId } from './undoManager';
import { MAX_KEPT_MISSES, type KeptOutcome } from './undoTypes';

const storage = chrome.storage.local as unknown as {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
};
let store: Record<string, unknown> = {};

beforeEach(() => {
  vi.clearAllMocks();
  store = {};
  storage.get.mockImplementation(async (keys: string[]) =>
    Object.fromEntries(keys.filter((key) => key in store).map((key) => [key, store[key]])),
  );
  storage.set.mockImplementation(async (items: Record<string, unknown>) => {
    Object.assign(store, items);
  });
});

const user = { userId: '00uFAKE1', userEmail: 'ada@example.com', userName: 'Ada Example' };

const outcome = (overrides: Partial<KeptOutcome> = {}): KeptOutcome => ({
  status: 'partly-done',
  total: 3,
  done: 1,
  misses: [
    { subject: '00uFAKE2', target: '00gFAKE1', reason: 'forbidden' },
    { subject: '00uFAKE3', target: '00gFAKE1', reason: 'stopped' },
  ],
  notKept: 0,
  ...overrides,
});

describe('attachRunOutcome', () => {
  it('keeps the outcome on the run’s newest entry, and reads it back validated', async () => {
    const runId = newRunId();
    await logBulkRemoveAction('00gFAKE1', 'Group A', [user], 'selection', undefined, { runId });
    await logBulkRemoveAction('00gFAKE2', 'Group B', [user], 'selection', undefined, { runId });

    expect(await attachRunOutcome(runId, outcome())).toBe(true);

    const { actions } = await getUndoHistory();
    expect(actions[0]?.outcome).toEqual(outcome());
    // Once per run, not per entry.
    expect(actions[1]?.outcome).toBeUndefined();
  });

  it('refuses an outcome carrying anything but ids — a name or an email is never stored', async () => {
    const runId = newRunId();
    await logBulkRemoveAction('00gFAKE1', 'Group A', [user], 'selection', undefined, { runId });

    const withEmail = outcome({
      misses: [{ subject: 'ada@example.com', reason: 'forbidden' }],
    });
    const withName = outcome({ misses: [{ subject: 'Ada Example', reason: 'forbidden' }] });
    const withText = { ...outcome(), error: 'You do not have permission' } as KeptOutcome;

    expect(await attachRunOutcome(runId, withEmail)).toBe(false);
    expect(await attachRunOutcome(runId, withName)).toBe(false);
    expect(await attachRunOutcome(runId, withText)).toBe(false);
    expect((await getUndoHistory()).actions[0]?.outcome).toBeUndefined();
  });

  it('refuses more misses than the bound', async () => {
    const runId = newRunId();
    await logBulkRemoveAction('00gFAKE1', 'Group A', [user], 'selection', undefined, { runId });
    const tooMany = outcome({
      misses: Array.from({ length: MAX_KEPT_MISSES + 1 }, (_, index) => ({
        subject: `00u${index}`,
        reason: 'forbidden' as const,
      })),
    });
    expect(await attachRunOutcome(runId, tooMany)).toBe(false);
  });

  it('keeps nothing for a run History does not hold', async () => {
    expect(await attachRunOutcome('run_gone', outcome())).toBe(false);
    expect((await getUndoHistory()).actions).toEqual([]);
  });

  it('drops a stored outcome that fails its schema, and still reads the entry', async () => {
    const runId = newRunId();
    await logBulkRemoveAction('00gFAKE1', 'Group A', [user], 'selection', undefined, { runId });
    const raw = store.undoHistory as { actions: Record<string, unknown>[] };
    raw.actions[0] = { ...raw.actions[0], outcome: { status: 'done', misses: 'tampered' } };

    const { actions } = await getUndoHistory();
    expect(actions).toHaveLength(1);
    expect(actions[0]?.outcome).toBeUndefined();
  });
});

describe('history writes are serialized', () => {
  it('keeps both an append and an attachRunOutcome that overlap', async () => {
    const runId = newRunId();
    await logBulkRemoveAction('00gFAKE1', 'Group A', [user], 'selection', undefined, { runId });

    // Make every read yield, so an unserialized read-modify-write interleaves.
    const read = storage.get.getMockImplementation() as (
      keys: string[],
    ) => Promise<Record<string, unknown>>;
    storage.get.mockImplementation(async (keys: string[]) => {
      const snapshot = await read(keys);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return snapshot;
    });

    const [kept] = await Promise.all([
      attachRunOutcome(runId, outcome()),
      logBulkRemoveAction('00gFAKE2', 'Group B', [user], 'selection'),
    ]);

    expect(kept).toBe(true);
    const { actions } = await getUndoHistory();
    expect(actions).toHaveLength(2);
    expect(actions.find((action) => action.runId === runId)?.outcome).toEqual(outcome());
  });

  it('returns false when the write to storage failed', async () => {
    const runId = newRunId();
    await logBulkRemoveAction('00gFAKE1', 'Group A', [user], 'selection', undefined, { runId });
    storage.set.mockRejectedValueOnce(new Error('quota'));

    expect(await attachRunOutcome(runId, outcome())).toBe(false);
    expect((await getUndoHistory()).actions[0]?.outcome).toBeUndefined();
  });
});
