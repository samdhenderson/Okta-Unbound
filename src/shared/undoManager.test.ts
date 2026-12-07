/**
 * Unit tests for the profile-update additions to the action history.
 *
 * Focused on two rules: the capture policy (an over-cap prior value is omitted
 * entirely, never truncated and never stored as `''`, which would be
 * indistinguishable from a genuinely empty value) and `markActionUndone`'s
 * `false` for an evicted entry, which is bookkeeping rather than failure.
 *
 * `chrome.storage.local` is the global mock from `src/test/setup.ts`, backed
 * here by an in-memory store so a write is readable by the next read.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  captureAttribute,
  captureAttributes,
  logPasswordChangeAction,
  logProfileUpdateAction,
  markActionUndone,
  logAction,
  getUndoHistory,
  MAX_CAPTURED_ATTRIBUTES,
  MAX_CAPTURED_VALUE_CHARS,
  MAX_RUN_ENTRIES,
  MAX_UNDO_ENTRIES,
  logBulkAddAction,
  MAX_CAPTURED_COHORT,
  pruneExpiredUndoHistory,
  UNDO_RETENTION_DAYS,
  newRunId,
  trimToRuns,
  type AttributeChange,
} from './undoManager';
import type { UndoAction } from './undoTypes';
import type { ChangeUserPasswordMetadata, UpdateUserProfileMetadata } from './undoTypes';

const storage = chrome.storage.local as unknown as {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
};

/** An in-memory `chrome.storage.local` so writes are visible to later reads. */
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

/** A change whose prior value is well within the caps. */
const change = (overrides: Partial<AttributeChange> = {}): AttributeChange => ({
  name: 'department',
  label: 'Department',
  beforeDisplay: 'Support',
  beforeRaw: 'Support',
  afterDisplay: 'Engineering',
  ...overrides,
});

describe('captureAttribute', () => {
  it('captures prior state for an ordinary change', () => {
    const captured = captureAttribute(change(), 0);

    expect(captured).toMatchObject({
      name: 'department',
      label: 'Department',
      beforeDisplay: 'Support',
      beforeRaw: 'Support',
      afterDisplay: 'Engineering',
      restorable: true,
    });
    expect(captured.omitted).toBeUndefined();
  });

  it('captures a genuinely empty prior value as an empty string', () => {
    // The counterpart to the omission cases below: '' means "was empty", and
    // must stay distinguishable from "not captured".
    const captured = captureAttribute(change({ beforeDisplay: '', beforeRaw: '' }), 0);

    expect(captured.beforeDisplay).toBe('');
    expect(captured.restorable).toBe(true);
  });

  it('omits an over-long prior value entirely rather than truncating it', () => {
    const captured = captureAttribute(
      change({
        beforeDisplay: 'x'.repeat(MAX_CAPTURED_VALUE_CHARS + 1),
        beforeRaw: 'x'.repeat(MAX_CAPTURED_VALUE_CHARS + 1),
      }),
      0,
    );

    expect(captured.beforeDisplay).toBeUndefined();
    expect(captured.beforeRaw).toBeUndefined();
    expect(captured.restorable).toBe(false);
    expect(captured.omitted).toBe('too-large');
    // What the write *set* is still recorded — the admin typed it.
    expect(captured.afterDisplay).toBe('Engineering');
  });

  it('keeps a prior value exactly at the cap', () => {
    const captured = captureAttribute(
      change({ beforeDisplay: 'x'.repeat(MAX_CAPTURED_VALUE_CHARS) }),
      0,
    );

    expect(captured.restorable).toBe(true);
    expect(captured.beforeDisplay).toHaveLength(MAX_CAPTURED_VALUE_CHARS);
  });

  it('omits prior state for changes past the attribute cap', () => {
    const captured = captureAttribute(change(), MAX_CAPTURED_ATTRIBUTES);

    expect(captured.beforeDisplay).toBeUndefined();
    expect(captured.beforeRaw).toBeUndefined();
    expect(captured.restorable).toBe(false);
    expect(captured.omitted).toBe('too-many');
  });
});

describe('captureAttribute, new value over the cap', () => {
  it('keeps neither value and marks the change unrestorable', () => {
    const captured = captureAttribute(
      change({ afterDisplay: 'x'.repeat(MAX_CAPTURED_VALUE_CHARS + 1) }),
      0,
    );

    expect(captured).toEqual({
      name: 'department',
      label: 'Department',
      restorable: false,
      omitted: 'new-too-large',
    });
  });

  it('keeps a new value exactly at the cap', () => {
    const atCap = 'x'.repeat(MAX_CAPTURED_VALUE_CHARS);
    expect(captureAttribute(change({ afterDisplay: atCap }), 0)).toMatchObject({
      afterDisplay: atCap,
      restorable: true,
    });
  });
});

describe('captureAttributes', () => {
  it('records every change, marking only the ones past the cap unrestorable', () => {
    const changes = Array.from({ length: MAX_CAPTURED_ATTRIBUTES + 2 }, (_, index) =>
      change({ name: `attr${index}` }),
    );

    const captured = captureAttributes(changes);

    expect(captured).toHaveLength(MAX_CAPTURED_ATTRIBUTES + 2);
    expect(captured.filter((entry) => entry.restorable)).toHaveLength(MAX_CAPTURED_ATTRIBUTES);
    expect(captured[MAX_CAPTURED_ATTRIBUTES].omitted).toBe('too-many');
    expect(captured[MAX_CAPTURED_ATTRIBUTES].beforeDisplay).toBeUndefined();
  });
});

describe('logProfileUpdateAction', () => {
  it('persists the capture policy, not the caller-supplied prior value', async () => {
    await logProfileUpdateAction('00uFAKE1', 'jane@example.com', 'Jane Doe', [
      change({ beforeDisplay: 'y'.repeat(MAX_CAPTURED_VALUE_CHARS + 1) }),
    ]);

    const history = await getUndoHistory();
    const metadata = history.actions[0].metadata as UpdateUserProfileMetadata;

    expect(metadata.changes[0].restorable).toBe(false);
    expect(metadata.changes[0].omitted).toBe('too-large');
    expect(metadata.changes[0].beforeDisplay).toBeUndefined();
    expect('beforeDisplay' in metadata.changes[0]).toBe(false);
  });

  it('describes up to three attributes and elides the rest', async () => {
    const names = ['department', 'title', 'division', 'costCenter', 'organization'];

    const action = await logProfileUpdateAction(
      '00uFAKE1',
      'jane@example.com',
      'Jane Doe',
      names.map((name) => change({ name })),
    );

    expect(action.description).toBe('Updated department, title, division and 2 more on Jane Doe');
    expect(action.status).toBe('completed');
  });

  it('describes an undo as a partial restore and records the link back', async () => {
    const action = await logProfileUpdateAction(
      '00uFAKE1',
      'jane@example.com',
      'Jane Doe',
      [change(), change({ name: 'title' }), change({ name: 'division' })],
      { undoOfActionId: 'action_original', originalAttributeCount: 5 },
    );

    expect(action.description).toBe('Restored 3 of 5 attributes on Jane Doe');
    expect((action.metadata as UpdateUserProfileMetadata).undoOfActionId).toBe('action_original');
  });

  it("records an unconfirmed write as 'partial' rather than completed", async () => {
    const action = await logProfileUpdateAction(
      '00uFAKE1',
      'jane@example.com',
      'Jane Doe',
      [change()],
      { status: 'partial' },
    );

    expect(action.status).toBe('partial');
    expect((await getUndoHistory()).actions[0].status).toBe('partial');
  });
});

describe('markActionUndone', () => {
  it('marks a known action undone', async () => {
    const original = await logProfileUpdateAction('00uFAKE1', 'jane@example.com', 'Jane Doe', [
      change(),
    ]);

    expect(await markActionUndone(original.id, 'action_undoing')).toBe(true);
    const history = await getUndoHistory();
    expect(history.actions.find((entry) => entry.id === original.id)?.status).toBe('undone');
  });

  it('returns false for an evicted action while leaving the history intact', async () => {
    const kept = await logAction('Something else', {
      type: 'ACTIVATE_RULE',
      ruleId: '0prFAKE1',
      ruleName: 'Rule',
    });

    // Not a failure: the write happened, only the entry it pointed at is gone.
    expect(await markActionUndone('action_evicted', 'action_undoing')).toBe(false);

    const history = await getUndoHistory();
    expect(history.actions).toHaveLength(1);
    expect(history.actions[0].id).toBe(kept.id);
    expect(history.actions[0].status).toBe('completed');
  });
});

describe('logPasswordChangeAction', () => {
  /** Read back the single entry the call under test just wrote. */
  const onlyEntry = async () => (await getUndoHistory()).actions[0];

  it('records the change with no prior state, because none exists', async () => {
    await logPasswordChangeAction('00uFAKE1', 'ada@example.com', 'Ada Lovelace', 'set');

    const entry = await onlyEntry();
    const metadata = entry.metadata as ChangeUserPasswordMetadata;

    expect(entry.type).toBe('CHANGE_USER_PASSWORD');
    expect(entry.status).toBe('completed');
    expect(metadata.mode).toBe('set');
    expect(metadata.userId).toBe('00uFAKE1');
    // Unlike a profile write, there is deliberately no `changes` array: Okta
    // returns no password, so nothing was captured and nothing can be restored.
    expect(metadata).not.toHaveProperty('changes');
  });

  it.each([
    ['email-reset', /reset email/i],
    ['set', /Set a password/i],
    ['temp', /temporary password/i],
  ] as const)('names the operation for mode %s', async (mode, matcher) => {
    await logPasswordChangeAction('00uFAKE1', 'ada@example.com', 'Ada Lovelace', mode);

    expect((await onlyEntry()).description).toMatch(matcher);
  });

  it('says so when the forced change did not land', async () => {
    // Two different end states — a password set and in force, versus a password
    // set that the user must still replace — which one "done" would collapse.
    await logPasswordChangeAction('00uFAKE1', 'ada@example.com', 'Ada', 'set-and-expire', {
      expired: false,
    });

    const entry = await onlyEntry();
    expect(entry.description).toMatch(/forced change was not applied/i);
    expect((entry.metadata as ChangeUserPasswordMetadata).expired).toBe(false);
  });

  it('carries an unconfirmed outcome as partial, not completed', async () => {
    await logPasswordChangeAction('00uFAKE1', 'ada@example.com', 'Ada', 'set', {
      status: 'partial',
    });

    expect((await onlyEntry()).status).toBe('partial');
  });

  it('falls back to the login when no display name is known', async () => {
    await logPasswordChangeAction('00uFAKE1', 'ada@example.com', '', 'set');

    expect((await onlyEntry()).description).toContain('ada@example.com');
  });

  it('stores no password value anywhere in the entry', async () => {
    // The whole entry is serialised to plaintext `chrome.storage.local`. The
    // function takes no value argument at all, which is the real guarantee;
    // this pins that no caller can smuggle one through the name fields either.
    await logPasswordChangeAction('00uFAKE1', 'ada@example.com', 'Ada', 'temp');

    expect(JSON.stringify(await onlyEntry())).not.toMatch(/password['"]?\s*:/i);
  });
});

describe('getUndoHistory read-back validation', () => {
  /** A stored entry envelope around a metadata payload, as `logAction` writes it. */
  const stored = (id: string, metadata: Record<string, unknown>, extra = {}) => ({
    id,
    type: metadata.type,
    // Recent: an entry past the retention window is left out of the read.
    timestamp: Date.now(),
    description: 'Something happened',
    metadata,
    status: 'completed',
    ...extra,
  });

  const target = { groupIds: ['00gFAKE1', '00gFAKE2'], name: 'Engineering' };
  const definition = { ...target, expression: 'user.department == "Eng"' };
  const membership = {
    userId: '00uFAKE1',
    userEmail: 'ada@example.com',
    userName: 'Ada',
    groupId: '00gFAKE1',
    groupName: 'Engineering',
  };
  const bulkUsers = [{ userId: '00uFAKE1', userName: 'Ada' }];
  const retired = { id: '0prFAKE2', name: 'Dup', expression: 'true', groupIds: ['00gFAKE1'] };

  /** One realistic entry per recorded type, including both CONSOLIDATE_RULE shapes. */
  const realistic: Record<string, unknown>[] = [
    { type: 'REMOVE_USER_FROM_GROUP', ...membership },
    { type: 'ADD_USER_TO_GROUP', ...membership },
    {
      type: 'BULK_REMOVE_USERS_FROM_GROUP',
      users: bulkUsers,
      groupId: '00gFAKE1',
      groupName: 'Engineering',
      operationType: 'multi_status',
      targetStatus: 'SUSPENDED,DEPROVISIONED',
    },
    {
      type: 'BULK_REMOVE_USERS_FROM_GROUP',
      users: bulkUsers,
      groupId: '00gFAKE1',
      groupName: 'Engineering',
      operationType: 'inactive',
    },
    {
      type: 'BULK_REMOVE_USERS_FROM_GROUP',
      users: bulkUsers,
      groupId: '00gFAKE1',
      groupName: 'Engineering',
      operationType: 'selection',
    },
    {
      type: 'BULK_ADD_USERS_TO_GROUP',
      users: bulkUsers,
      groupId: '00gFAKE1',
      groupName: 'Engineering',
    },
    { type: 'ACTIVATE_RULE', ruleId: '0prFAKE1', ruleName: 'Eng rule' },
    { type: 'DEACTIVATE_RULE', ruleId: '0prFAKE1', ruleName: 'Eng rule' },
    {
      type: 'CONSOLIDATE_RULE',
      keptRuleId: '0prFAKE1',
      before: target,
      after: target,
      retiredRules: [retired],
    },
    {
      type: 'CONSOLIDATE_RULE',
      createdRuleId: '0prFAKE3',
      createdRuleName: 'Merged',
      createdGroupIds: ['00gFAKE1'],
      retiredRules: [retired],
    },
    { type: 'UPDATE_RULE_TARGETS', ruleId: '0prFAKE1', before: target, after: target },
    {
      type: 'UPDATE_RULE_CONDITION',
      ruleId: '0prFAKE1',
      ruleName: 'Eng rule',
      before: definition,
      after: definition,
      undoOfActionId: 'action_1_abc',
    },
    {
      type: 'UPDATE_USER_PROFILE',
      userId: '00uFAKE1',
      userLogin: 'ada@example.com',
      userName: 'Ada',
      changes: [
        {
          name: 'department',
          label: 'Department',
          beforeDisplay: 'Support',
          beforeRaw: 'Support',
          afterDisplay: 'Engineering',
          restorable: true,
        },
        {
          name: 'bio',
          label: 'Bio',
          afterDisplay: 'x',
          restorable: false,
          omitted: 'too-large',
        },
      ],
    },
    {
      type: 'BULK_UPDATE_USER_PROFILE',
      attributeName: 'department',
      attributeLabel: 'Department',
      afterDisplay: 'Engineering',
      users: [
        { userId: '00uFAKE1', beforeRaw: null, restorable: true },
        { userId: '00uFAKE2', restorable: false, omitted: 'too-large' },
      ],
      unconfirmedUserIds: ['00uFAKE3'],
    },
    {
      type: 'CHANGE_USER_PASSWORD',
      userId: '00uFAKE1',
      userLogin: 'ada@example.com',
      userName: 'Ada',
      mode: 'set-and-expire',
      expired: false,
    },
  ];

  it.each(realistic.map((metadata, index) => [`${metadata.type} #${index}`, metadata] as const))(
    'loads a realistic stored %s entry unchanged',
    async (_label, metadata) => {
      const entry = stored('action_1_aaa', metadata, { undoneByActionId: 'action_2_bbb' });
      store.undoHistory = { actions: [entry], maxSize: 50 };

      const history = await getUndoHistory();

      expect(history.actions).toEqual([entry]);
    },
  );

  it('strips the email an older version stored on a bulk entry', async () => {
    const legacy = stored('action_1_aaa', {
      type: 'BULK_ADD_USERS_TO_GROUP',
      users: [{ userId: '00uFAKE1', userEmail: 'ada@example.com', userName: 'Ada' }],
      groupId: '00gFAKE1',
      groupName: 'Engineering',
    });
    store.undoHistory = { actions: [legacy], maxSize: 50 };

    const [entry] = (await getUndoHistory()).actions;

    expect((entry.metadata as { users: unknown[] }).users).toEqual([
      { userId: '00uFAKE1', userName: 'Ada' },
    ]);
  });

  it('drops a malformed entry among valid ones and keeps the rest', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const good1 = stored('action_1_aaa', realistic[0]);
    const good2 = stored('action_2_bbb', realistic[5]);
    const wrongShape = stored('action_3_ccc', {
      type: 'BULK_ADD_USERS_TO_GROUP',
      users: 'not-an-array',
      groupId: '00gFAKE1',
      groupName: 'SECRET-GROUP-NAME',
    });
    const typeMismatch = { ...stored('action_4_ddd', realistic[5]), type: 'ADD_USER_TO_GROUP' };
    store.undoHistory = {
      actions: [good1, wrongShape, typeMismatch, 'garbage', null, good2],
      maxSize: 50,
    };

    const history = await getUndoHistory();

    expect(history.actions).toEqual([good1, good2]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('SECRET-GROUP-NAME');
    expect(warn.mock.calls[0]).toContainEqual({ dropped: 4, total: 6 });
    warn.mockRestore();
  });

  it('does not warn when every entry is valid', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    store.undoHistory = { actions: [stored('action_1_aaa', realistic[0])], maxSize: 50 };

    await getUndoHistory();

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('falls back to the default cap when the stored maxSize is not a number', async () => {
    store.undoHistory = { actions: [], maxSize: 'lots' };

    expect((await getUndoHistory()).maxSize).toBe(50);
  });

  it('returns an empty history when the stored value has no actions array', async () => {
    store.undoHistory = { actions: 'nope' };

    expect(await getUndoHistory()).toEqual({ actions: [], maxSize: 50 });
  });
});

describe('the history cap counts runs, not entries', () => {
  const entry = (id: string, runId?: string): UndoAction => ({
    id,
    type: 'ADD_USER_TO_GROUP',
    // Recent: an entry past the retention window is left out of a stored read.
    timestamp: Date.now(),
    description: id,
    status: 'completed',
    metadata: {
      type: 'ADD_USER_TO_GROUP',
      userId: '00uFAKE1',
      userEmail: 'user@example.com',
      userName: 'User',
      groupId: '00gFAKE1',
      groupName: 'Group',
    },
    ...(runId ? { runId } : {}),
  });

  it('keeps a six-group run as one run, so it evicts one older single edit, not six', () => {
    const run = Array.from({ length: 6 }, (_, i) => entry(`run_${i}`, 'run_A'));
    const singles = Array.from({ length: 3 }, (_, i) => entry(`single_${i}`));
    // Newest first: the run, then three single entries; cap of 3 runs.
    const kept = trimToRuns([...run, ...singles], 3);

    expect(kept.map((a) => a.id)).toEqual([...run.map((a) => a.id), 'single_0', 'single_1']);
  });

  it('reads an entry with no runId as its own run (history written before runs)', () => {
    const old = Array.from({ length: 5 }, (_, i) => entry(`old_${i}`));

    expect(trimToRuns(old, 3).map((a) => a.id)).toEqual(['old_0', 'old_1', 'old_2']);
  });

  it('drops an older run whole rather than in part when the entry backstop is reached', () => {
    const newest = Array.from({ length: MAX_UNDO_ENTRIES - 1 }, (_, i) => entry(`n_${i}`, 'run_N'));
    const older = [entry('o_0', 'run_O'), entry('o_1', 'run_O')];

    const kept = trimToRuns([...newest, ...older], 50);

    expect(kept).toHaveLength(MAX_UNDO_ENTRIES - 1);
    expect(kept.some((a) => a.runId === 'run_O')).toBe(false);
  });

  it('stores the runId on a membership entry, and the run counts once against the cap', async () => {
    store.undoHistory = { actions: [], maxSize: 2 };
    const runId = newRunId();
    await logAction('single', entry('x').metadata);
    await logBulkAddAction('00gFAKE1', 'One', [], { runId });
    await logBulkAddAction('00gFAKE2', 'Two', [], { runId });

    const history = await getUndoHistory();
    expect(history.actions.map((a) => a.description)).toEqual([
      'Added 0 users to Two',
      'Added 0 users to One',
      'single',
    ]);
    expect(history.actions[0].runId).toBe(runId);
  });

  it('drops a runId offered for a type that never shares a run', async () => {
    const action = await logAction(
      'Changed a password',
      {
        type: 'CHANGE_USER_PASSWORD',
        userId: '00uFAKE1',
        userLogin: 'user@example.com',
        userName: 'User',
        mode: 'temp',
      },
      'completed',
      { runId: 'run_X' },
    );
    expect(action.runId).toBeUndefined();
  });

  it('rejects a stored runId that is not a bounded string', async () => {
    store.undoHistory = {
      actions: [{ ...entry('a'), runId: 'r'.repeat(65) }, entry('b')],
      maxSize: 50,
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect((await getUndoHistory()).actions.map((a) => a.id)).toEqual(['b']);
    warn.mockRestore();
  });

  it('holds a run the panel writes to MAX_RUN_ENTRIES, so trimming never cuts it', async () => {
    store.undoHistory = { actions: [], maxSize: 50 };
    const runId = newRunId();
    for (let i = 0; i < MAX_RUN_ENTRIES + 3; i += 1) {
      await logAction(`member ${i}`, entry(`m${i}`).metadata, 'completed', { runId });
    }

    const history = await getUndoHistory();
    expect(history.actions.filter((a) => a.runId === runId)).toHaveLength(MAX_RUN_ENTRIES);
    // The overflow is kept, each entry a run of its own.
    expect(history.actions.filter((a) => a.runId === undefined)).toHaveLength(3);
    expect(MAX_RUN_ENTRIES).toBeLessThan(MAX_UNDO_ENTRIES);
  });

  it('keeps the newest entries of a run only a hand-edited store could make too long', () => {
    const huge = Array.from({ length: MAX_UNDO_ENTRIES + 5 }, (_, i) => entry(`h_${i}`, 'run_H'));
    const kept = trimToRuns(huge, 50);
    expect(kept).toHaveLength(MAX_UNDO_ENTRIES);
    expect(kept[0].id).toBe('h_0');
  });

  it('clamps a stored maxSize, so a corrupted value cannot widen the cap', async () => {
    store.undoHistory = { actions: [], maxSize: 10_000 };
    expect((await getUndoHistory()).maxSize).toBe(50);
    store.undoHistory = { actions: [], maxSize: 20 };
    expect((await getUndoHistory()).maxSize).toBe(20);
    store.undoHistory = { actions: [], maxSize: Infinity };
    expect((await getUndoHistory()).maxSize).toBe(50);
  });
});

describe('bulk membership entries keep ids, and names only up to the cohort cap', () => {
  it('stores no email, and no name past the cap', async () => {
    const users = Array.from({ length: MAX_CAPTURED_COHORT + 2 }, (_, index) => ({
      userId: `00uFAKE${index}`,
      userEmail: `user${index}@example.com`,
      userName: `User ${index}`,
    }));

    await logBulkAddAction('00gFAKE1', 'Engineering', users);

    const stored = JSON.stringify(store);
    expect(stored).not.toContain('@example.com');
    const [entry] = (await getUndoHistory()).actions;
    const kept = (entry.metadata as { users: { userId: string; userName?: string }[] }).users;
    expect(kept).toHaveLength(MAX_CAPTURED_COHORT + 2);
    expect(kept[MAX_CAPTURED_COHORT - 1]).toEqual({
      userId: `00uFAKE${MAX_CAPTURED_COHORT - 1}`,
      userName: `User ${MAX_CAPTURED_COHORT - 1}`,
    });
    expect(kept[MAX_CAPTURED_COHORT]).toEqual({ userId: `00uFAKE${MAX_CAPTURED_COHORT}` });
  });
});

describe('entries expire after the retention window', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('leaves an expired entry out of the read, and prune takes it off disk', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      await logBulkAddAction('00gFAKE1', 'Old', [{ userId: '00uFAKE1', userName: 'Ada' }]);
      vi.setSystemTime(new Date(Date.now() + (UNDO_RETENTION_DAYS - 1) * DAY));
      await logBulkAddAction('00gFAKE2', 'Recent', [{ userId: '00uFAKE2', userName: 'Bo' }]);

      // One day short of the window for the old entry: both are still read.
      expect((await getUndoHistory()).actions).toHaveLength(2);

      vi.setSystemTime(new Date(Date.now() + 2 * DAY));
      const read = (await getUndoHistory()).actions;
      expect(read.map((action) => action.description)).toEqual(['Added 1 user to Recent']);
      // The read hides it; storage still holds it until a write or the prune.
      expect((store.undoHistory as { actions: unknown[] }).actions).toHaveLength(2);

      await pruneExpiredUndoHistory();
      expect((store.undoHistory as { actions: unknown[] }).actions).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('writes nothing when no entry has expired, so it cannot overwrite a newer write', async () => {
    await logBulkAddAction('00gFAKE1', 'Recent', [{ userId: '00uFAKE1', userName: 'Ada' }]);
    storage.set.mockClear();

    await pruneExpiredUndoHistory();

    expect(storage.set).not.toHaveBeenCalled();
  });
});
