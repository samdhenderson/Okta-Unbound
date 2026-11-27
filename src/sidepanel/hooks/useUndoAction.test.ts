/**
 * Tests for {@link useUndoAction} — the extension's first undo executor.
 *
 * What these pin:
 *
 * - **Only profile writes and rule-target and rule-condition edits are undoable.** Table-driven over
 *   the other `ActionType`s, each of which must come back with a reason rather
 *   than an attempt.
 * - **Drift refuses, and reports names only.** Including the case where a third
 *   party set the attribute *back* to its old value: "is it still what we wrote?"
 *   catches that; "does it still differ from before?" does not.
 * - **The write order** `updateUserProfile` → `logProfileUpdateAction` →
 *   `markActionUndone`, recorded through a shared call-order array. Reversing the
 *   last two lets the log's stale read clobber the status flag.
 * - **An evicted original is not a failure**, and an already-undone entry costs no
 *   API call.
 * - **A rule-target undo is the same edit run backwards**, refused as `drifted`
 *   when the rule's groups are no longer what the edit left.
 * - **A rule-condition undo writes the previous definition forward**, refused as
 *   `drifted` when the expression is no longer byte-for-byte what the edit left.
 *
 * The Okta API is mocked at the `useOktaApi` facade, and the undo manager is mocked
 * so history writes are observable without storage.
 */
import { NOT_UNDOABLE_TEXT, NOT_UNDOABLE_TYPE } from '../../shared/reversibility';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useUndoAction, type UndoOutcome } from './useUndoAction';
import {
  logAction,
  logBulkProfileUpdateAction,
  logProfileUpdateAction,
  markActionUndone,
} from '../../shared/undoManager';
import { runBatch, type RunBatchOptions } from '../../shared/scheduler/runBatch';
import type {
  ActionType,
  BulkProfileUserCapture,
  CapturedAttribute,
  UndoAction,
  UndoActionMetadata,
} from '../../shared/undoTypes';
import type { OktaGroupRule, OktaUser } from '../../shared/types';

/** Every mutating call, in the order it happened. The order is the assertion. */
const calls: string[] = [];

const api = {
  getUserRaw: vi.fn(),
  updateUserProfile: vi.fn(),
  // The bulk path fans out over a cohort, so it goes through the tracked runner
  // rather than a hand-rolled `Promise.all`. This fake runs the task over every
  // item, as the real one does for a batch that neither fails nor cancels.
  runOperation: vi.fn(async (_name: string, items: unknown[], task: never) => {
    const run = task as unknown as (item: unknown, index: number) => Promise<void>;
    for (const [index, item] of items.entries()) await run(item, index);
    return {
      results: [],
      total: items.length,
      completed: items.length,
      failed: 0,
      skipped: 0,
      stoppedByError: false,
      cancelled: false,
    };
  }),
  // The rule-target path runs its steps through the real batch runner, so
  // stop-on-error behaves as shipped; the profile paths above keep their fake.
  getRawGroupRule: vi.fn(),
  updateGroupRule: vi.fn(),
  activateGroupRule: vi.fn(),
  deactivateGroupRule: vi.fn(),
  getCurrentUser: vi.fn(),
};

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => api,
}));

vi.mock('../../shared/storage/auditStore', () => ({
  auditStore: { logOperation: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../../shared/undoManager', () => ({
  logAction: vi.fn(),
  logProfileUpdateAction: vi.fn(),
  logBulkProfileUpdateAction: vi.fn(),
  markActionUndone: vi.fn(),
}));

const mockedLog = vi.mocked(logProfileUpdateAction);
const mockedBulkLog = vi.mocked(logBulkProfileUpdateAction);
const mockedMark = vi.mocked(markActionUndone);
const mockedLogAction = vi.mocked(logAction);

/** A restorable captured change. */
const captured = (name: string, before: string, after: string): CapturedAttribute => ({
  name,
  label: name,
  beforeDisplay: before,
  beforeRaw: before,
  afterDisplay: after,
  restorable: true,
});

/**
 * An unrestorable one: `beforeDisplay`/`beforeRaw` are **absent**, not empty —
 * the capture policy dropped an over-cap value rather than truncating it.
 */
const omitted = (name: string, after: string): CapturedAttribute => ({
  name,
  label: name,
  afterDisplay: after,
  restorable: false,
  omitted: 'too-large',
});

/** A profile-update entry with the given changes. */
const profileAction = (
  changes: CapturedAttribute[],
  status: UndoAction['status'] = 'completed',
): UndoAction => ({
  id: 'action_original',
  type: 'UPDATE_USER_PROFILE',
  timestamp: 1_700_000_000_000,
  description: 'Updated department on Ada Lovelace',
  status,
  metadata: {
    type: 'UPDATE_USER_PROFILE',
    userId: '00uFAKE0000000000001',
    userLogin: 'user@example.com',
    userName: 'Ada Lovelace',
    changes,
  },
});

/** A live user whose profile carries the given attributes. */
const liveUser = (profile: Record<string, unknown>): OktaUser =>
  ({
    id: '00uFAKE0000000000001',
    status: 'ACTIVE',
    profile: {
      login: 'user@example.com',
      email: 'user@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      ...profile,
    },
  }) as OktaUser;

const renderUndo = () => renderHook(() => useUndoAction({ targetTabId: 1 })).result;

/** Drive one undo to completion inside `act`, so `undoingActionId` has settled. */
async function runUndo(action: UndoAction): Promise<UndoOutcome> {
  const result = renderUndo();
  let outcome!: UndoOutcome;
  await act(async () => {
    outcome = await result.current.undo(action);
  });
  return outcome;
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;

  api.getUserRaw.mockImplementation(async () => liveUser({ department: 'Platform' }));
  api.updateUserProfile.mockImplementation(async () => {
    calls.push('updateUserProfile');
    return { kind: 'saved', user: liveUser({ department: 'Engineering' }) };
  });
  mockedLog.mockImplementation(async () => {
    calls.push('logProfileUpdateAction');
    return { id: 'action_undo' } as UndoAction;
  });
  mockedMark.mockImplementation(async () => {
    calls.push('markActionUndone');
    return true;
  });
  mockedBulkLog.mockImplementation(async () => {
    calls.push('logBulkProfileUpdateAction');
    return { id: 'action_undo' } as UndoAction;
  });
});

/** A captured cohort member whose prior value survives the capture policy. */
const capturedUser = (userId: string, before: unknown): BulkProfileUserCapture => ({
  userId,
  beforeRaw: before,
  restorable: true,
});

/** One whose prior value the capture policy dropped. */
const omittedUser = (userId: string): BulkProfileUserCapture => ({
  userId,
  restorable: false,
  omitted: 'too-large',
});

/** A bulk profile run entry: one attribute, one value, a cohort of prior values. */
const bulkAction = (
  users: BulkProfileUserCapture[],
  overrides: {
    afterDisplay?: string;
    unconfirmedUserIds?: string[];
    status?: UndoAction['status'];
  } = {},
): UndoAction => ({
  id: 'action_bulk',
  type: 'BULK_UPDATE_USER_PROFILE',
  timestamp: 1_700_000_000_000,
  description: 'Set Department on 2 users',
  status: overrides.status ?? 'completed',
  metadata: {
    type: 'BULK_UPDATE_USER_PROFILE',
    attributeName: 'department',
    attributeLabel: 'Department',
    afterDisplay: 'afterDisplay' in overrides ? overrides.afterDisplay : 'Advertising',
    users,
    unconfirmedUserIds: overrides.unconfirmedUserIds ?? [],
  },
});

/** A live user carrying the given department. */
const bulkUser = (id: string, department: unknown): OktaUser =>
  ({ id, status: 'ACTIVE', profile: { department } }) as unknown as OktaUser;

describe('undoability — only profile writes and rule-target edits have an undo path', () => {
  /** One representative entry per non-undoable action type. */
  const otherTypes: Array<[Exclude<ActionType, 'UPDATE_USER_PROFILE'>, UndoActionMetadata]> = [
    [
      'REMOVE_USER_FROM_GROUP',
      {
        type: 'REMOVE_USER_FROM_GROUP',
        userId: '00uFAKE1',
        userEmail: 'user@example.com',
        userName: 'Ada',
        groupId: '00gFAKE1',
        groupName: 'Engineering',
      },
    ],
    [
      'ADD_USER_TO_GROUP',
      {
        type: 'ADD_USER_TO_GROUP',
        userId: '00uFAKE1',
        userEmail: 'user@example.com',
        userName: 'Ada',
        groupId: '00gFAKE1',
        groupName: 'Engineering',
      },
    ],
    [
      'BULK_REMOVE_USERS_FROM_GROUP',
      {
        type: 'BULK_REMOVE_USERS_FROM_GROUP',
        users: [],
        groupId: '00gFAKE1',
        groupName: 'Engineering',
        operationType: 'deprovisioned',
      },
    ],
    [
      'BULK_ADD_USERS_TO_GROUP',
      {
        type: 'BULK_ADD_USERS_TO_GROUP',
        users: [],
        groupId: '00gFAKE1',
        groupName: 'Engineering',
      },
    ],
    ['ACTIVATE_RULE', { type: 'ACTIVATE_RULE', ruleId: '0prFAKE1', ruleName: 'Auto-add' }],
    ['DEACTIVATE_RULE', { type: 'DEACTIVATE_RULE', ruleId: '0prFAKE1', ruleName: 'Auto-add' }],
    [
      'CONSOLIDATE_RULE',
      {
        type: 'CONSOLIDATE_RULE',
        createdRuleId: '0prFAKE9',
        createdRuleName: 'Merged',
        createdGroupIds: ['00gFAKE1'],
        retiredRules: [],
      },
    ],
  ];

  it.each(otherTypes)('%s is not undoable, with a reason', async (type, metadata) => {
    const action: UndoAction = {
      id: `action_${type}`,
      type,
      timestamp: 1_700_000_000_000,
      description: 'Something happened',
      status: 'completed',
      metadata,
    };

    const result = renderUndo();

    const verdict = result.current.undoability(action);
    expect(verdict.undoable).toBe(false);
    // Retargeted to the reason code: the type's own code, with a full sentence behind it.
    expect(verdict.undoable === false && verdict.code).toBe(
      NOT_UNDOABLE_TYPE[type as keyof typeof NOT_UNDOABLE_TYPE],
    );
    expect(
      verdict.undoable === false && NOT_UNDOABLE_TEXT[verdict.code].long.length,
    ).toBeGreaterThan(20);

    expect(await runUndo(action)).toEqual({
      kind: 'not-undoable',
      code: NOT_UNDOABLE_TYPE[type as keyof typeof NOT_UNDOABLE_TYPE],
      reason: expect.any(String),
    });
    expect(api.getUserRaw).not.toHaveBeenCalled();
    expect(api.updateUserProfile).not.toHaveBeenCalled();
  });

  it('refuses a `partial` entry — an unconfirmed write is not a known prior state', async () => {
    const action = profileAction([captured('department', 'Platform', 'Engineering')], 'partial');
    const result = renderUndo();

    expect(result.current.undoability(action).undoable).toBe(false);
    expect(await runUndo(action)).toEqual({
      kind: 'not-undoable',
      code: 'outcome-unknown',
      reason: expect.stringContaining('never confirmed'),
    });
    expect(api.updateUserProfile).not.toHaveBeenCalled();
  });

  it('refuses a `failed` entry', () => {
    const action = profileAction([captured('department', 'Platform', 'Engineering')], 'failed');
    expect(renderUndo().current.undoability(action).undoable).toBe(false);
  });

  it('refuses when no change captured a prior value', () => {
    const action = profileAction([omitted('bio', 'a very long value')]);
    const verdict = renderUndo().current.undoability(action);

    expect(verdict.undoable).toBe(false);
    expect(verdict.undoable === false && verdict.code).toBe('nothing-captured');
  });

  it('counts restorable against total for a mixed entry', () => {
    const action = profileAction([
      captured('department', 'Platform', 'Engineering'),
      omitted('bio', 'a very long value'),
      captured('title', 'Intern', 'Engineer'),
    ]);

    expect(renderUndo().current.undoability(action)).toEqual({
      undoable: true,
      restorable: 2,
      total: 3,
    });
  });
});

describe('drift', () => {
  it('refuses when an attribute is no longer what the write set', async () => {
    api.getUserRaw.mockResolvedValue(liveUser({ department: 'Finance' }));
    const action = profileAction([captured('department', 'Platform', 'Engineering')]);

    const outcome = await runUndo(action);

    expect(outcome).toEqual({ kind: 'drifted', attributeNames: ['department'] });
    expect(api.updateUserProfile).not.toHaveBeenCalled();
  });

  it('reports attribute names only — no value reaches the outcome', async () => {
    api.getUserRaw.mockResolvedValue(liveUser({ department: 'Finance' }));
    const action = profileAction([captured('department', 'Platform', 'Engineering')]);

    const outcome = await runUndo(action);

    // Every value involved — the prior, the written, and the drifted current one
    // — must be absent from anything the hook hands back.
    const serialized = JSON.stringify(outcome);
    expect(serialized).not.toContain('Finance');
    expect(serialized).not.toContain('Platform');
    expect(serialized).not.toContain('Engineering');
  });

  it('detects drift even when the live value equals the value before the edit', async () => {
    // Someone else set `department` back to `Platform`: it "matches before", but it
    // is no longer what our write set, so undoing would overwrite their change.
    api.getUserRaw.mockResolvedValue(liveUser({ department: 'Platform' }));
    const action = profileAction([captured('department', 'Platform', 'Engineering')]);

    const outcome = await runUndo(action);

    expect(outcome).toEqual({ kind: 'drifted', attributeNames: ['department'] });
    expect(api.updateUserProfile).not.toHaveBeenCalled();
  });

  it('compares through `toDisplay`, so 5 and "5" agree', async () => {
    api.getUserRaw.mockResolvedValue(liveUser({ employeeNumber: 5 }));
    const action = profileAction([captured('employeeNumber', '4', '5')]);

    const outcome = await runUndo(action);

    expect(outcome).toMatchObject({ kind: 'undone' });
  });
});

describe('the restoring write', () => {
  it('writes the prior values and reports what it restored', async () => {
    api.getUserRaw.mockResolvedValue(liveUser({ department: 'Engineering', title: 'Engineer' }));
    const action = profileAction([
      captured('department', 'Platform', 'Engineering'),
      captured('title', 'Intern', 'Engineer'),
    ]);

    const outcome = await runUndo(action);

    expect(api.updateUserProfile).toHaveBeenCalledWith('00uFAKE0000000000001', {
      department: 'Platform',
      title: 'Intern',
    });
    expect(outcome).toEqual({
      kind: 'undone',
      restored: 2,
      skipped: 0,
      unit: 'attribute',
      actionId: 'action_undo',
    });
  });

  it('records the undo entry before marking the original undone', async () => {
    api.getUserRaw.mockResolvedValue(liveUser({ department: 'Engineering' }));
    const action = profileAction([captured('department', 'Platform', 'Engineering')]);

    await runUndo(action);

    // Both history calls are read-modify-write over one storage key. Reversed,
    // the log's already-stale read would save over the status flag.
    expect(calls).toEqual(['updateUserProfile', 'logProfileUpdateAction', 'markActionUndone']);
  });

  it('links the new entry to the original in both directions', async () => {
    api.getUserRaw.mockResolvedValue(liveUser({ department: 'Engineering' }));
    const action = profileAction([
      captured('department', 'Platform', 'Engineering'),
      omitted('bio', 'a very long value'),
    ]);

    await runUndo(action);

    expect(mockedLog).toHaveBeenCalledWith(
      '00uFAKE0000000000001',
      'user@example.com',
      'Ada Lovelace',
      expect.any(Array),
      { undoOfActionId: 'action_original', originalAttributeCount: 2 },
    );
    expect(mockedMark).toHaveBeenCalledWith('action_original', 'action_undo');
  });

  it('restores what it can and announces what it skipped', async () => {
    api.getUserRaw.mockResolvedValue(
      liveUser({ department: 'Engineering', title: 'Engineer', city: 'Berlin' }),
    );
    const action = profileAction([
      captured('department', 'Platform', 'Engineering'),
      omitted('bio', 'a very long value'),
      captured('title', 'Intern', 'Engineer'),
      omitted('notes', 'another very long value'),
      captured('city', 'London', 'Berlin'),
    ]);

    const outcome = await runUndo(action);

    // The patch carries the three restorable keys and nothing else — an omitted
    // attribute has no prior value to write, and `undefined` would blank it.
    expect(api.updateUserProfile).toHaveBeenCalledWith('00uFAKE0000000000001', {
      department: 'Platform',
      title: 'Intern',
      city: 'London',
    });
    expect(outcome).toEqual({
      kind: 'undone',
      restored: 3,
      skipped: 2,
      unit: 'attribute',
      actionId: 'action_undo',
    });
  });

  it('still reports success when the original was evicted by the history cap', async () => {
    api.getUserRaw.mockResolvedValue(liveUser({ department: 'Engineering' }));
    mockedMark.mockResolvedValue(false);
    const action = profileAction([captured('department', 'Platform', 'Engineering')]);

    const outcome = await runUndo(action);

    expect(outcome).toMatchObject({ kind: 'undone', restored: 1 });
  });

  it('fails when the user cannot be re-read, without writing anything', async () => {
    api.getUserRaw.mockResolvedValue(null);
    const action = profileAction([captured('department', 'Platform', 'Engineering')]);

    const outcome = await runUndo(action);

    expect(outcome).toMatchObject({ kind: 'failed' });
    expect(api.updateUserProfile).not.toHaveBeenCalled();
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it('does not mark the original undone when Okta rejects the write', async () => {
    api.getUserRaw.mockResolvedValue(liveUser({ department: 'Engineering' }));
    api.updateUserProfile.mockResolvedValue({ kind: 'failed', error: 'Okta said no', status: 400 });
    const action = profileAction([captured('department', 'Platform', 'Engineering')]);

    const outcome = await runUndo(action);

    // Retargeted (Recovery PR): the reason is the status's code, never Okta's text.
    expect(outcome).toEqual({
      kind: 'failed',
      error: 'Okta rejected the previous values. Okta refused the request (400).',
    });
    expect(mockedMark).not.toHaveBeenCalled();
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it('records an unconfirmed write as `partial` but never marks the original undone', async () => {
    api.getUserRaw.mockResolvedValue(liveUser({ department: 'Engineering' }));
    api.updateUserProfile.mockResolvedValue({
      kind: 'unknown',
      error: 'The update could not be confirmed.',
    });
    const action = profileAction([captured('department', 'Platform', 'Engineering')]);

    const outcome = await runUndo(action);

    expect(outcome).toMatchObject({ kind: 'failed' });
    expect(mockedLog).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(Array),
      expect.objectContaining({ status: 'partial' }),
    );
    expect(mockedMark).not.toHaveBeenCalled();
  });
});

describe('an already-undone entry', () => {
  it('short-circuits before any request', async () => {
    const action = profileAction([captured('department', 'Platform', 'Engineering')], 'undone');

    const outcome = await runUndo(action);

    expect(outcome).toEqual({ kind: 'already-undone' });
    expect(api.getUserRaw).not.toHaveBeenCalled();
    expect(api.updateUserProfile).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });
});

describe('every ActionType is accounted for', () => {
  /**
   * A `Record` keyed on `ActionType` itself, so adding a mutating operation
   * breaks this file until someone decides what undoing it means. The `Exclude`
   * in `NOT_UNDOABLE` is the same forcing function on the source side; this is
   * the runtime half — every type either has an undo path or a sentence.
   */
  const everyType: Record<ActionType, UndoActionMetadata> = {
    REMOVE_USER_FROM_GROUP: {
      type: 'REMOVE_USER_FROM_GROUP',
      userId: '00uFAKE1',
      userEmail: 'user@example.com',
      userName: 'Ada',
      groupId: '00gFAKE1',
      groupName: 'Engineering',
    },
    ADD_USER_TO_GROUP: {
      type: 'ADD_USER_TO_GROUP',
      userId: '00uFAKE1',
      userEmail: 'user@example.com',
      userName: 'Ada',
      groupId: '00gFAKE1',
      groupName: 'Engineering',
    },
    BULK_REMOVE_USERS_FROM_GROUP: {
      type: 'BULK_REMOVE_USERS_FROM_GROUP',
      users: [],
      groupId: '00gFAKE1',
      groupName: 'Engineering',
      operationType: 'deprovisioned',
    },
    BULK_ADD_USERS_TO_GROUP: {
      type: 'BULK_ADD_USERS_TO_GROUP',
      users: [],
      groupId: '00gFAKE1',
      groupName: 'Engineering',
    },
    ACTIVATE_RULE: { type: 'ACTIVATE_RULE', ruleId: '0prFAKE1', ruleName: 'Auto-add' },
    DEACTIVATE_RULE: { type: 'DEACTIVATE_RULE', ruleId: '0prFAKE1', ruleName: 'Auto-add' },
    CONSOLIDATE_RULE: {
      type: 'CONSOLIDATE_RULE',
      createdRuleId: '0prFAKE9',
      createdRuleName: 'Merged',
      createdGroupIds: ['00gFAKE1'],
      retiredRules: [],
    },
    UPDATE_RULE_TARGETS: {
      type: 'UPDATE_RULE_TARGETS',
      ruleId: '0prFAKE1',
      before: { groupIds: ['00gFAKE1'], name: 'Auto-add' },
      after: { groupIds: ['00gFAKE1', '00gFAKE2'], name: 'Auto-add' },
    },
    UPDATE_RULE_CONDITION: {
      type: 'UPDATE_RULE_CONDITION',
      ruleId: '0prFAKE1',
      ruleName: 'Auto-add',
      before: { groupIds: ['00gFAKE1'], name: 'Auto-add', expression: 'user.title=="Engineer"' },
      after: {
        groupIds: ['00gFAKE1'],
        name: 'Auto-add',
        expression: 'user.title=="Engineer" OR user.department=="Engineering"',
      },
    },
    UPDATE_USER_PROFILE: {
      type: 'UPDATE_USER_PROFILE',
      userId: '00uFAKE1',
      userLogin: 'user@example.com',
      userName: 'Ada',
      changes: [captured('department', 'Platform', 'Engineering')],
    },
    BULK_UPDATE_USER_PROFILE: {
      type: 'BULK_UPDATE_USER_PROFILE',
      attributeName: 'department',
      attributeLabel: 'Department',
      afterDisplay: 'Advertising',
      users: [capturedUser('00uFAKE1', 'Marketing')],
      unconfirmedUserIds: [],
    },
    CHANGE_USER_PASSWORD: {
      type: 'CHANGE_USER_PASSWORD',
      userId: '00uFAKE1',
      userLogin: 'user@example.com',
      userName: 'Ada',
      mode: 'set',
    },
  };

  const undoable: ActionType[] = [
    'UPDATE_USER_PROFILE',
    'BULK_UPDATE_USER_PROFILE',
    'UPDATE_RULE_TARGETS',
    'UPDATE_RULE_CONDITION',
  ];

  it.each(Object.entries(everyType))('%s states an undo path or a reason', (type, metadata) => {
    const action: UndoAction = {
      id: `action_${type}`,
      type: type as ActionType,
      timestamp: 1_700_000_000_000,
      description: 'Something happened',
      status: 'completed',
      metadata,
    };

    const verdict = renderUndo().current.undoability(action);

    expect(verdict.undoable).toBe(undoable.includes(type as ActionType));
    if (!verdict.undoable) expect(NOT_UNDOABLE_TEXT[verdict.code].long.length).toBeGreaterThan(20);
  });
});

describe('undoing a bulk profile run', () => {
  beforeEach(() => {
    api.getUserRaw.mockImplementation(async (userId: string) => bulkUser(userId, 'Advertising'));
  });

  it('writes each user’s own previous value back', async () => {
    const action = bulkAction([
      capturedUser('00uFAKE1', 'Marketing'),
      capturedUser('00uFAKE2', 'Sales'),
    ]);

    const outcome = await runUndo(action);

    expect(api.updateUserProfile).toHaveBeenCalledWith('00uFAKE1', { department: 'Marketing' });
    expect(api.updateUserProfile).toHaveBeenCalledWith('00uFAKE2', { department: 'Sales' });
    expect(outcome).toEqual({
      kind: 'undone',
      restored: 2,
      skipped: 0,
      unit: 'user',
      actionId: 'action_undo',
    });
    expect(mockedMark).toHaveBeenCalledWith('action_bulk', 'action_undo');
  });

  it('records the undo entry before marking the original undone', async () => {
    await runUndo(bulkAction([capturedUser('00uFAKE1', 'Marketing')]));

    expect(calls).toEqual(['updateUserProfile', 'logBulkProfileUpdateAction', 'markActionUndone']);
  });

  it('counts the users it cannot restore rather than silently dropping them', async () => {
    const action = bulkAction([capturedUser('00uFAKE1', 'Marketing'), omittedUser('00uFAKE2')], {
      unconfirmedUserIds: ['00uFAKE3'],
    });

    const outcome = await runUndo(action);

    expect(outcome).toEqual({
      kind: 'undone',
      restored: 1,
      skipped: 2,
      unit: 'user',
      actionId: 'action_undo',
    });
    expect(api.updateUserProfile).toHaveBeenCalledTimes(1);
  });

  it('refuses whole when the attribute is no longer what the run set', async () => {
    api.getUserRaw.mockImplementation(async (userId: string) =>
      bulkUser(userId, userId === '00uFAKE2' ? 'Finance' : 'Advertising'),
    );
    const action = bulkAction([
      capturedUser('00uFAKE1', 'Marketing'),
      capturedUser('00uFAKE2', 'Sales'),
    ]);

    const outcome = await runUndo(action);

    expect(outcome).toEqual({ kind: 'drifted', attributeNames: ['department'] });
    expect(api.updateUserProfile).not.toHaveBeenCalled();
  });

  it('detects drift even when a user was set back to the value they had before', async () => {
    api.getUserRaw.mockImplementation(async () => bulkUser('00uFAKE1', 'Marketing'));

    expect(await runUndo(bulkAction([capturedUser('00uFAKE1', 'Marketing')]))).toEqual({
      kind: 'drifted',
      attributeNames: ['department'],
    });
  });

  it('compares through `toDisplay`, so 5 and "5" agree', async () => {
    api.getUserRaw.mockImplementation(async () => bulkUser('00uFAKE1', 5));
    const action = bulkAction([capturedUser('00uFAKE1', 'Marketing')], { afterDisplay: '5' });

    expect(await runUndo(action)).toMatchObject({ kind: 'undone', restored: 1 });
  });

  it('writes nothing when part of the cohort cannot be re-read', async () => {
    api.getUserRaw.mockImplementation(async (userId: string) =>
      userId === '00uFAKE2' ? null : bulkUser(userId, 'Advertising'),
    );
    const action = bulkAction([
      capturedUser('00uFAKE1', 'Marketing'),
      capturedUser('00uFAKE2', 'Sales'),
    ]);

    const outcome = await runUndo(action);

    expect(outcome).toEqual({
      kind: 'failed',
      error: expect.stringContaining('could not be read'),
    });
    expect(api.updateUserProfile).not.toHaveBeenCalled();
  });

  it('never marks the original undone when part of the restore did not land', async () => {
    api.updateUserProfile.mockImplementation(async (userId: string) => {
      calls.push('updateUserProfile');
      return userId === '00uFAKE2'
        ? { kind: 'unknown', error: 'could not be confirmed' }
        : { kind: 'saved', user: bulkUser(userId, 'Marketing') };
    });
    const action = bulkAction([
      capturedUser('00uFAKE1', 'Marketing'),
      capturedUser('00uFAKE2', 'Sales'),
    ]);

    const outcome = await runUndo(action);

    expect(outcome).toMatchObject({ kind: 'failed' });
    expect(outcome).toEqual({
      kind: 'failed',
      error: expect.stringContaining('could not be confirmed'),
    });
    expect(mockedMark).not.toHaveBeenCalled();
  });

  it('offers no undo of an entry that has no captured previous value', async () => {
    const action = bulkAction([omittedUser('00uFAKE1')]);

    expect(renderUndo().current.undoability(action).undoable).toBe(false);
    expect(await runUndo(action)).toMatchObject({ kind: 'not-undoable' });
    expect(api.updateUserProfile).not.toHaveBeenCalled();
  });

  it('offers no undo of a restore, which set no single value to check against', async () => {
    const action = bulkAction([capturedUser('00uFAKE1', 'Marketing')], {
      afterDisplay: undefined,
    });

    const verdict = renderUndo().current.undoability(action);

    expect(verdict.undoable).toBe(false);
    expect(verdict.undoable === false && verdict.code).toBe('restore-has-no-undo');
    expect(await runUndo(action)).toMatchObject({ kind: 'not-undoable' });
    expect(api.getUserRaw).not.toHaveBeenCalled();
  });
});

describe('undoing a rule-target edit', () => {
  /** A raw rule as Okta returns it now. */
  const liveRule = (groupIds: string[], over: Partial<OktaGroupRule> = {}): OktaGroupRule => ({
    id: '0prFAKE1',
    name: 'Auto-add',
    status: 'ACTIVE',
    type: 'group_rule',
    created: '',
    lastUpdated: '',
    conditions: { expression: { value: 'user.department=="Eng"', type: 'x' } },
    actions: { assignUserToGroups: { groupIds } },
    ...over,
  });

  /** The edit being undone: it added 00gFAKE2. */
  const ruleAction = (status: UndoAction['status'] = 'completed'): UndoAction => ({
    id: 'action_rule',
    type: 'UPDATE_RULE_TARGETS',
    timestamp: 1_700_000_000_000,
    description: 'Edited target groups on rule: Auto-add',
    status,
    metadata: {
      type: 'UPDATE_RULE_TARGETS',
      ruleId: '0prFAKE1',
      before: { groupIds: ['00gFAKE1'], name: 'Auto-add' },
      after: { groupIds: ['00gFAKE1', '00gFAKE2'], name: 'Auto-add' },
    },
  });

  beforeEach(() => {
    api.runOperation.mockImplementation(((
      _name: string,
      items: unknown[],
      task: (item: unknown, index: number) => Promise<unknown>,
      options?: RunBatchOptions<unknown>,
    ) => runBatch(items, task, options)) as never);
    api.getRawGroupRule.mockResolvedValue(liveRule(['00gFAKE1', '00gFAKE2']));
    api.getCurrentUser.mockResolvedValue({ kind: 'resolved', email: 'admin@example.com', id: 'a' });
    api.deactivateGroupRule.mockImplementation(async () => {
      calls.push('pause');
      return { kind: 'done' };
    });
    api.updateGroupRule.mockImplementation(
      async (_id: string, body: { actions: OktaGroupRule['actions'] }) => {
        calls.push('save');
        return { kind: 'saved', rule: liveRule(body.actions?.assignUserToGroups?.groupIds ?? []) };
      },
    );
    api.activateGroupRule.mockImplementation(async () => {
      calls.push('resume');
      return { kind: 'done' };
    });
    mockedLogAction.mockImplementation(async (description, metadata, status) => {
      calls.push('logAction');
      return {
        id: 'action_undo',
        type: metadata.type,
        timestamp: 2,
        description,
        metadata,
        status: status ?? 'completed',
      };
    });
  });

  it('writes the previous groups back and marks the original undone, in that order', async () => {
    const outcome = await runUndo(ruleAction());

    expect(api.updateGroupRule.mock.calls[0][1]).toMatchObject({
      actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } },
    });
    expect(calls).toEqual(['pause', 'save', 'resume', 'logAction', 'markActionUndone']);
    expect(mockedLogAction.mock.calls[0][1]).toMatchObject({
      type: 'UPDATE_RULE_TARGETS',
      undoOfActionId: 'action_rule',
      before: { groupIds: ['00gFAKE1', '00gFAKE2'] },
      after: { groupIds: ['00gFAKE1'] },
    });
    expect(mockedMark).toHaveBeenCalledWith('action_rule', 'action_undo');
    expect(outcome).toEqual({
      kind: 'undone',
      restored: 1,
      skipped: 0,
      unit: 'target group',
      actionId: 'action_undo',
    });
  });

  it('refuses as drifted when the groups are no longer what the edit left, and says what changed', async () => {
    api.getRawGroupRule.mockResolvedValue(liveRule(['00gFAKE1', '00gFAKE2', '00gFAKE7']));

    const outcome = await runUndo(ruleAction());

    expect(outcome).toEqual({
      kind: 'drifted',
      attributeNames: ['Target groups'],
      rule: {
        now: { groupIds: ['00gFAKE1', '00gFAKE2', '00gFAKE7'], name: 'Auto-add' },
        added: ['00gFAKE7'],
        removed: [],
        nameChanged: false,
      },
    });
    expect(calls).toEqual([]);
    expect(mockedMark).not.toHaveBeenCalled();
  });

  it('detects drift even when the rule was set back to its pre-edit groups', async () => {
    api.getRawGroupRule.mockResolvedValue(liveRule(['00gFAKE1']));

    expect((await runUndo(ruleAction())).kind).toBe('drifted');
    expect(calls).toEqual([]);
  });

  it('refuses as drifted when the rule was renamed since', async () => {
    api.getRawGroupRule.mockResolvedValue(
      liveRule(['00gFAKE1', '00gFAKE2'], { name: 'Renamed elsewhere' }),
    );

    const outcome = await runUndo(ruleAction());

    expect(outcome).toMatchObject({ kind: 'drifted', attributeNames: ['Rule name'] });
  });

  it('fails without writing when the rule cannot be re-read', async () => {
    api.getRawGroupRule.mockResolvedValue(null);

    expect((await runUndo(ruleAction())).kind).toBe('failed');
    expect(calls).toEqual([]);
  });

  it('reports the restore with the rule left paused when the resume is rejected', async () => {
    api.activateGroupRule.mockResolvedValue({ kind: 'failed', error: '403' });

    const outcome = await runUndo(ruleAction());

    expect(outcome).toMatchObject({ kind: 'undone', ruleStatus: 'paused' });
    expect(mockedMark).toHaveBeenCalledTimes(1);
  });

  it('never marks the original undone when the save is not confirmed', async () => {
    api.updateGroupRule.mockResolvedValue({ kind: 'unknown', error: 'not confirmed' });

    const outcome = await runUndo(ruleAction());

    expect(outcome.kind).toBe('failed');
    expect(mockedLogAction.mock.calls[0][2]).toBe('partial');
    expect(mockedMark).not.toHaveBeenCalled();
  });

  it('never marks the original undone when Okta rejects the save', async () => {
    api.updateGroupRule.mockResolvedValue({ kind: 'failed', error: 'Invalid group', status: 400 });

    const outcome = await runUndo(ruleAction());

    expect(outcome.kind).toBe('failed');
    // Retargeted (Recovery PR): the status's reason, never Okta's text.
    expect(outcome.kind === 'failed' && outcome.error).toContain('Okta refused the request (400).');
    expect(outcome.kind === 'failed' && outcome.error).not.toContain('Invalid group');
    expect(mockedLogAction).not.toHaveBeenCalled();
    expect(mockedMark).not.toHaveBeenCalled();
  });

  it('only ever shows fixed copy on a failed undo — Okta text in any step never reaches `error`', async () => {
    // `describeTargetUndo` renders `outcome.error` as the summary, so this is the
    // boundary: every failing step carries a sentinel that must not come out.
    const sentinel = 'OKTA-RAW-TEXT-SENTINEL';
    const failures: Array<() => void> = [
      () => api.updateGroupRule.mockResolvedValue({ kind: 'failed', error: sentinel, status: 400 }),
      () => api.updateGroupRule.mockResolvedValue({ kind: 'unknown', error: sentinel }),
      () =>
        api.deactivateGroupRule.mockResolvedValue({ kind: 'failed', error: sentinel, status: 403 }),
      () => api.deactivateGroupRule.mockResolvedValue({ kind: 'unknown', error: sentinel }),
    ];
    for (const arrange of failures) {
      api.getRawGroupRule.mockResolvedValue(
        liveRule(['00gFAKE1', '00gFAKE2'], { status: 'ACTIVE' }),
      );
      arrange();
      const outcome = await runUndo(ruleAction());
      expect(outcome.kind).toBe('failed');
      expect(outcome.kind === 'failed' && outcome.error).not.toContain(sentinel);
      vi.clearAllMocks();
    }
  });
});

describe('undoing a rule-condition edit', () => {
  const EDITED = 'user.department=="Eng" OR user.title=="Engineer"';
  const PREVIOUS = 'user.department=="Eng"';

  /** A raw rule as Okta returns it now. */
  const liveRule = (expression: string, over: Partial<OktaGroupRule> = {}): OktaGroupRule => ({
    id: '0prFAKE1',
    name: 'Auto-add',
    status: 'ACTIVE',
    type: 'group_rule',
    created: '',
    lastUpdated: '',
    conditions: { expression: { value: expression, type: 'urn:okta:expression:1.0' } },
    actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } },
    ...over,
  });

  /** The edit being undone: it widened the condition. */
  const conditionAction = (before = PREVIOUS): UndoAction => ({
    id: 'action_condition',
    type: 'UPDATE_RULE_CONDITION',
    timestamp: 1_700_000_000_000,
    description: 'Edited the condition of rule Auto-add',
    status: 'completed',
    metadata: {
      type: 'UPDATE_RULE_CONDITION',
      ruleId: '0prFAKE1',
      ruleName: 'Auto-add',
      before: { groupIds: ['00gFAKE1'], name: 'Auto-add', expression: before },
      after: { groupIds: ['00gFAKE1'], name: 'Auto-add', expression: EDITED },
    },
  });

  beforeEach(() => {
    api.runOperation.mockImplementation(((
      _name: string,
      items: unknown[],
      task: (item: unknown, index: number) => Promise<unknown>,
      options?: RunBatchOptions<unknown>,
    ) => runBatch(items, task, options)) as never);
    api.getRawGroupRule.mockResolvedValue(liveRule(EDITED));
    api.getCurrentUser.mockResolvedValue({ kind: 'resolved', email: 'admin@example.com', id: 'a' });
    api.deactivateGroupRule.mockImplementation(async () => {
      calls.push('pause');
      return { kind: 'done' };
    });
    api.updateGroupRule.mockImplementation(
      async (_id: string, body: { conditions: OktaGroupRule['conditions'] }) => {
        calls.push('save');
        return { kind: 'saved', rule: liveRule(body.conditions?.expression?.value ?? '') };
      },
    );
    api.activateGroupRule.mockImplementation(async () => {
      calls.push('resume');
      return { kind: 'done' };
    });
    mockedLogAction.mockImplementation(async (description, metadata, status) => {
      calls.push('logAction');
      return {
        id: 'action_undo',
        type: metadata.type,
        timestamp: 2,
        description,
        metadata,
        status: status ?? 'completed',
      };
    });
  });

  it('is offered for an entry that recorded a previous condition', () => {
    expect(renderUndo().current.undoability(conditionAction())).toEqual({
      undoable: true,
      restorable: 1,
      total: 1,
    });
  });

  it('is not offered when the entry recorded no previous condition', async () => {
    const action = conditionAction('');

    expect(renderUndo().current.undoability(action)).toMatchObject({ undoable: false });
    expect(await runUndo(action)).toMatchObject({ kind: 'not-undoable' });
    expect(api.getRawGroupRule).not.toHaveBeenCalled();
  });

  it('writes the previous definition back, records the undo, then marks the original undone', async () => {
    const outcome = await runUndo(conditionAction());

    expect(api.updateGroupRule.mock.calls[0][1]).toMatchObject({
      name: 'Auto-add',
      conditions: { expression: { value: PREVIOUS } },
      actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } },
    });
    expect(calls).toEqual(['pause', 'save', 'resume', 'logAction', 'markActionUndone']);
    expect(mockedLogAction.mock.calls[0][1]).toEqual({
      type: 'UPDATE_RULE_CONDITION',
      ruleId: '0prFAKE1',
      ruleName: 'Auto-add',
      undoOfActionId: 'action_condition',
      before: { groupIds: ['00gFAKE1'], name: 'Auto-add', expression: EDITED },
      after: { groupIds: ['00gFAKE1'], name: 'Auto-add', expression: PREVIOUS },
    });
    expect(mockedMark).toHaveBeenCalledWith('action_condition', 'action_undo');
    expect(outcome).toEqual({
      kind: 'undone',
      restored: 1,
      skipped: 0,
      unit: 'rule definition',
      actionId: 'action_undo',
    });
  });

  it('refuses as drifted when the expression is no longer what the edit left, byte for byte', async () => {
    // One added space: someone else saved the rule since.
    api.getRawGroupRule.mockResolvedValue(liveRule(`${EDITED} `));

    const outcome = await runUndo(conditionAction());

    expect(outcome).toEqual({
      kind: 'drifted',
      attributeNames: ['Condition'],
      rule: {
        now: { groupIds: ['00gFAKE1'], name: 'Auto-add' },
        added: [],
        removed: [],
        nameChanged: false,
        expressionChanged: true,
      },
    });
    expect(calls).toEqual([]);
    expect(mockedLogAction).not.toHaveBeenCalled();
    expect(mockedMark).not.toHaveBeenCalled();
  });

  it('detects drift even when the rule was set back to its pre-edit condition', async () => {
    api.getRawGroupRule.mockResolvedValue(liveRule(PREVIOUS));

    expect((await runUndo(conditionAction())).kind).toBe('drifted');
    expect(calls).toEqual([]);
  });

  it('reports the restore with the rule left paused when the resume is rejected', async () => {
    api.activateGroupRule.mockResolvedValue({ kind: 'failed', error: '403' });

    const outcome = await runUndo(conditionAction());

    expect(outcome).toMatchObject({ kind: 'undone', ruleStatus: 'paused' });
  });

  it('never marks the original undone when the save is not confirmed', async () => {
    api.updateGroupRule.mockResolvedValue({ kind: 'unknown', error: 'not confirmed' });

    const outcome = await runUndo(conditionAction());

    expect(outcome.kind).toBe('failed');
    expect(mockedLogAction.mock.calls[0][2]).toBe('partial');
    expect(mockedMark).not.toHaveBeenCalled();
  });

  it('never marks the original undone when Okta rejects the save', async () => {
    api.updateGroupRule.mockResolvedValue({
      kind: 'failed',
      error: 'Invalid expression',
      status: 400,
    });

    const outcome = await runUndo(conditionAction());

    // Retargeted (Recovery PR): the status's reason, never Okta's text.
    expect(outcome.kind === 'failed' && outcome.error).toContain('Okta refused the request (400).');
    expect(outcome.kind === 'failed' && outcome.error).not.toContain('Invalid expression');
    expect(calls).toEqual(['pause', 'resume']);
    expect(mockedMark).not.toHaveBeenCalled();
  });
});
