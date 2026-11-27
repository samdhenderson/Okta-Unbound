/**
 * Tests for {@link executeRuleTargetWrite} and {@link useRuleTargetWrite} — the
 * in-place edit of a rule's target groups.
 *
 * What these pin:
 *
 * - **Step order.** An active rule is paused, saved, then resumed; an inactive
 *   one is only saved. The body comes from the fresh re-read.
 * - **Changed-since refusal.** A rule whose groups (or name, when checked) are
 *   no longer what the editor started from is refused before any write.
 * - **Three-state steps.** A resume left `unknown` is reported as such, never as
 *   a rejection; a rejected resume leaves the rule `paused`; a missed pause halts
 *   the run; a missed save still resumes the rule.
 * - **Recording.** History only when the groups changed or may have; audit for
 *   every attempted write, attributed to the resolved admin or to nobody.
 *
 * The runner is the real `runBatch`, so stop-on-error behaves as in production.
 * The undo manager and the audit store are mocked. All identifiers are fake.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  executeRuleTargetWrite,
  useRuleTargetWrite,
  type RuleTargetWriteApi,
  type RuleTargetWriteResult,
} from './useRuleTargetWrite';
import { runBatch, type RunBatchOptions } from '../../shared/scheduler/runBatch';
import { logAction } from '../../shared/undoManager';
import { auditStore } from '../../shared/storage/auditStore';
import type { OktaGroupRule } from '../../shared/types';

vi.mock('../../shared/storage/auditStore', () => ({
  auditStore: { logOperation: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../../shared/undoManager', () => ({
  logAction: vi.fn(),
}));

const mockedLog = vi.mocked(logAction);
const mockedAudit = vi.mocked(auditStore);

const RULE_ID = '0prFAKERULE1';

/** Every write, in the order it happened. */
const calls: string[] = [];

/** A raw rule as Okta returns it. */
function rawRule(over: Partial<OktaGroupRule> = {}): OktaGroupRule {
  return {
    id: RULE_ID,
    name: 'Engineering',
    status: 'ACTIVE',
    type: 'group_rule',
    created: '',
    lastUpdated: '',
    conditions: {
      expression: { value: 'user.department=="Eng"', type: 'urn:okta:expression:1.0' },
    },
    actions: { assignUserToGroups: { groupIds: ['00gFAKE1', '00gFAKE2'] } },
    ...over,
  };
}

const api = {
  getRawGroupRule: vi.fn(),
  updateGroupRule: vi.fn(),
  activateGroupRule: vi.fn(),
  deactivateGroupRule: vi.fn(),
  getCurrentUser: vi.fn(),
  // The real batch runner, so `concurrency` and `stopOnError` behave as shipped.
  runOperation: vi.fn(
    (
      _name: string,
      items: unknown[],
      task: (item: unknown, index: number) => Promise<unknown>,
      options?: RunBatchOptions<unknown>,
    ) => runBatch(items, task, options),
  ),
};

const typedApi = api as unknown as RuleTargetWriteApi;

/** The edit most tests run: drop 00gFAKE2, add 00gFAKE3. */
const EDIT = {
  ruleId: RULE_ID,
  expectedGroupIds: ['00gFAKE1', '00gFAKE2'],
  nextGroupIds: ['00gFAKE1', '00gFAKE3'],
};

/** Narrow to the ran shape, failing the test otherwise. */
function ran(result: RuleTargetWriteResult) {
  if (result.kind !== 'ran') throw new Error(`expected a run, got ${result.kind}`);
  return result;
}

/** The single audit entry the run wrote. */
function onlyAuditEntry() {
  expect(mockedAudit.logOperation).toHaveBeenCalledTimes(1);
  return mockedAudit.logOperation.mock.calls[0][0];
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  api.getRawGroupRule.mockResolvedValue(rawRule());
  api.getCurrentUser.mockResolvedValue({
    kind: 'resolved',
    email: 'admin@example.com',
    id: '00uFAKEADMIN',
  });
  api.deactivateGroupRule.mockImplementation(async () => {
    calls.push('pause');
    return { kind: 'done' };
  });
  api.updateGroupRule.mockImplementation(
    async (_id: string, body: { name: string; actions: unknown }) => {
      calls.push('save');
      return {
        kind: 'saved',
        rule: rawRule({ status: 'INACTIVE', name: body.name, actions: body.actions as never }),
      };
    },
  );
  api.activateGroupRule.mockImplementation(async () => {
    calls.push('resume');
    return { kind: 'done' };
  });
  mockedLog.mockImplementation(async (description, metadata, status) => ({
    id: 'action_new',
    type: metadata.type,
    timestamp: 1,
    description,
    metadata,
    status: status ?? 'completed',
  }));
  mockedAudit.logOperation.mockResolvedValue(undefined);
});

describe('step order', () => {
  it('pauses, saves, then resumes an active rule, saving the fresh read with new groups', async () => {
    const result = ran(await executeRuleTargetWrite(typedApi, EDIT));

    expect(calls).toEqual(['pause', 'save', 'resume']);
    expect(api.updateGroupRule).toHaveBeenCalledWith(RULE_ID, {
      type: 'group_rule',
      name: 'Engineering',
      conditions: rawRule().conditions,
      actions: { assignUserToGroups: { groupIds: ['00gFAKE1', '00gFAKE3'] } },
    });
    expect(result.groups).toBe('saved');
    expect(result.ruleStatus).toBe('as-before');
    expect(result.steps.map((s) => s.status)).toEqual(['done', 'done', 'done']);
  });

  it('runs the steps one at a time through the tracked runner', async () => {
    await executeRuleTargetWrite(typedApi, EDIT);

    expect(api.runOperation).toHaveBeenCalledTimes(1);
    expect(api.runOperation.mock.calls[0][3]).toMatchObject({ concurrency: 1 });
  });

  it('only saves an inactive rule', async () => {
    api.getRawGroupRule.mockResolvedValue(rawRule({ status: 'INACTIVE' }));

    const result = ran(await executeRuleTargetWrite(typedApi, EDIT));

    expect(calls).toEqual(['save']);
    expect(result.ruleStatus).toBe('as-before');
  });

  it('sends the new name in the same save', async () => {
    await executeRuleTargetWrite(typedApi, { ...EDIT, nextName: 'Eng all' });

    expect(api.updateGroupRule.mock.calls[0][1]).toMatchObject({ name: 'Eng all' });
  });

  it('reports each step as it starts and settles', async () => {
    const onStep = vi.fn();

    await executeRuleTargetWrite(typedApi, { ...EDIT, onStep });

    expect(onStep.mock.calls).toEqual([
      ['pause', 'active'],
      ['pause', 'done'],
      ['save', 'active'],
      ['save', 'done'],
      ['resume', 'active'],
      ['resume', 'done'],
    ]);
  });

  it("records what Okta returned as the rule's new state", async () => {
    api.updateGroupRule.mockResolvedValue({
      kind: 'saved',
      rule: rawRule({ actions: { assignUserToGroups: { groupIds: ['00gFAKE3', '00gFAKE1'] } } }),
    });

    const result = ran(await executeRuleTargetWrite(typedApi, EDIT));

    expect(result.after.groupIds).toEqual(['00gFAKE3', '00gFAKE1']);
    expect(result.before).toEqual({ groupIds: ['00gFAKE1', '00gFAKE2'], name: 'Engineering' });
  });
});

describe('refusals before any write', () => {
  it('refuses when the rule changed since the editor read it, naming the difference', async () => {
    api.getRawGroupRule.mockResolvedValue(
      rawRule({
        actions: { assignUserToGroups: { groupIds: ['00gFAKE1', '00gFAKE2', '00gFAKE9'] } },
      }),
    );

    const result = await executeRuleTargetWrite(typedApi, EDIT);

    expect(result).toMatchObject({
      kind: 'changed-since',
      added: ['00gFAKE9'],
      removed: [],
      nameChanged: false,
    });
    expect(calls).toEqual([]);
    expect(api.getCurrentUser).not.toHaveBeenCalled();
    expect(mockedLog).not.toHaveBeenCalled();
    expect(mockedAudit.logOperation).not.toHaveBeenCalled();
  });

  it('ignores order when comparing the groups', async () => {
    api.getRawGroupRule.mockResolvedValue(
      rawRule({ actions: { assignUserToGroups: { groupIds: ['00gFAKE2', '00gFAKE1'] } } }),
    );

    expect((await executeRuleTargetWrite(typedApi, EDIT)).kind).toBe('ran');
  });

  it('refuses when the name changed and the name is checked', async () => {
    api.getRawGroupRule.mockResolvedValue(rawRule({ name: 'Renamed elsewhere' }));

    const result = await executeRuleTargetWrite(typedApi, { ...EDIT, expectedName: 'Engineering' });

    expect(result).toMatchObject({ kind: 'changed-since', nameChanged: true });
    expect(calls).toEqual([]);
  });

  it('refuses when the rule cannot be re-read', async () => {
    api.getRawGroupRule.mockResolvedValue(null);

    expect(await executeRuleTargetWrite(typedApi, EDIT)).toEqual({ kind: 'unreadable' });
    expect(calls).toEqual([]);
  });

  it('refuses when the fresh read shows a Broken rule', async () => {
    api.getRawGroupRule.mockResolvedValue(rawRule({ status: 'INVALID' }));

    expect(await executeRuleTargetWrite(typedApi, EDIT)).toEqual({
      kind: 'blocked',
      reason: 'broken',
    });
    expect(calls).toEqual([]);
  });
});

describe('three-state steps', () => {
  it('reports a resume left unknown as unknown — the groups saved, the status unconfirmed', async () => {
    api.activateGroupRule.mockResolvedValue({ kind: 'unknown', error: 'not confirmed' });

    const result = ran(await executeRuleTargetWrite(typedApi, EDIT));

    expect(result.groups).toBe('saved');
    expect(result.ruleStatus).toBe('unknown');
    expect(result.steps[2]).toEqual({ step: 'resume', status: 'unknown', error: 'no answer' });
    // The groups write was confirmed, so the entry is undoable.
    expect(mockedLog.mock.calls[0][2]).toBe('completed');
    expect(onlyAuditEntry().result).toBe('partial');
  });

  it('leaves the rule paused when the resume is rejected, and says so', async () => {
    api.activateGroupRule.mockResolvedValue({ kind: 'failed', error: '403' });

    const result = ran(await executeRuleTargetWrite(typedApi, EDIT));

    expect(result.groups).toBe('saved');
    expect(result.ruleStatus).toBe('paused');
    expect(result.steps[2].status).toBe('rejected');
  });

  it('halts when the pause is rejected: nothing saved, nothing resumed, nothing recorded as history', async () => {
    api.deactivateGroupRule.mockResolvedValue({
      kind: 'failed',
      error: 'SENTINEL-errorSummary',
      status: 403,
    });

    const result = ran(await executeRuleTargetWrite(typedApi, EDIT));

    expect(api.updateGroupRule).not.toHaveBeenCalled();
    expect(api.activateGroupRule).not.toHaveBeenCalled();
    expect(result.steps.map((s) => s.status)).toEqual(['rejected', 'not-run', 'not-run']);
    expect(result.groups).toBe('unchanged');
    expect(result.ruleStatus).toBe('as-before');
    expect(result.entry).toBeNull();
    expect(mockedLog).not.toHaveBeenCalled();
    const audit = onlyAuditEntry();
    expect(audit.result).toBe('failed');
    // Retargeted: the audit entry stores the step's reason code, never Okta's text.
    expect(audit.details.errorMessages).toEqual(['pause: refused (403)']);
    expect(audit.details.apiRequestCount).toBe(2);
  });

  it('halts on an unknown pause and reports the status as unknown', async () => {
    api.deactivateGroupRule.mockResolvedValue({ kind: 'unknown', error: 'not confirmed' });

    const result = ran(await executeRuleTargetWrite(typedApi, EDIT));

    expect(api.updateGroupRule).not.toHaveBeenCalled();
    expect(result.ruleStatus).toBe('unknown');
    expect(result.groups).toBe('unchanged');
  });

  it('still resumes the rule when the save is rejected, so it is left as found', async () => {
    api.updateGroupRule.mockResolvedValue({ kind: 'failed', error: 'Invalid group' });

    const result = ran(await executeRuleTargetWrite(typedApi, EDIT));

    expect(calls).toEqual(['pause', 'resume']);
    expect(result.groups).toBe('unchanged');
    expect(result.ruleStatus).toBe('as-before');
    expect(result.after).toEqual(result.before);
    expect(mockedLog).not.toHaveBeenCalled();
    expect(onlyAuditEntry().result).toBe('failed');
  });

  it('records an unconfirmed save as partial history', async () => {
    api.updateGroupRule.mockResolvedValue({ kind: 'unknown', error: 'not confirmed' });

    const result = ran(await executeRuleTargetWrite(typedApi, EDIT));

    expect(result.groups).toBe('unknown');
    expect(result.after.groupIds).toEqual(['00gFAKE1', '00gFAKE3']);
    expect(mockedLog.mock.calls[0][2]).toBe('partial');
    expect(onlyAuditEntry().result).toBe('partial');
  });
});

describe('recording', () => {
  it('writes an undo entry with both sides of the edit', async () => {
    const result = ran(await executeRuleTargetWrite(typedApi, { ...EDIT, nextName: 'Eng all' }));

    expect(mockedLog).toHaveBeenCalledTimes(1);
    expect(mockedLog.mock.calls[0][1]).toEqual({
      type: 'UPDATE_RULE_TARGETS',
      ruleId: RULE_ID,
      before: { groupIds: ['00gFAKE1', '00gFAKE2'], name: 'Engineering' },
      after: { groupIds: ['00gFAKE1', '00gFAKE3'], name: 'Eng all' },
    });
    expect(result.entry?.id).toBe('action_new');
  });

  it('links an undo entry to the one it undoes', async () => {
    await executeRuleTargetWrite(typedApi, { ...EDIT, undoOfActionId: 'action_original' });

    expect(mockedLog.mock.calls[0][1]).toMatchObject({ undoOfActionId: 'action_original' });
  });

  it('attributes the audit entry to the signed-in admin', async () => {
    await executeRuleTargetWrite(typedApi, EDIT);

    const audit = onlyAuditEntry();
    expect(audit.action).toBe('update_rule_targets');
    expect(audit.performedBy).toBe('admin@example.com');
    expect(audit.actorResolution).toBe('resolved');
    expect(audit.result).toBe('success');
    expect(audit.details.apiRequestCount).toBe(4);
  });

  it('records no actor, never a placeholder, when the lookup names nobody — and still writes', async () => {
    api.getCurrentUser.mockResolvedValue({ kind: 'unavailable', reason: 'failed' });

    await executeRuleTargetWrite(typedApi, EDIT);

    expect(calls).toEqual(['pause', 'save', 'resume']);
    const audit = onlyAuditEntry();
    expect(audit.performedBy).toBeNull();
    expect(audit.actorResolution).toBe('unavailable');
  });

  it('still reports the run when the audit write itself rejects', async () => {
    mockedAudit.logOperation.mockRejectedValue(new Error('idb unavailable'));

    const result = ran(await executeRuleTargetWrite(typedApi, EDIT));

    expect(result.groups).toBe('saved');
  });
});

describe('useRuleTargetWrite', () => {
  it('raises the actor notice when the run could not name the admin', async () => {
    api.getCurrentUser.mockResolvedValue({ kind: 'unavailable', reason: 'failed' });
    const { result } = renderHook(() => useRuleTargetWrite({ api: typedApi }));

    await act(async () => {
      await result.current.writeTargets(EDIT);
    });

    expect(result.current.actorNotice?.type).toBe('warning');
  });

  it('raises no notice for a resolved admin', async () => {
    const { result } = renderHook(() => useRuleTargetWrite({ api: typedApi }));

    let outcome!: RuleTargetWriteResult;
    await act(async () => {
      outcome = await result.current.writeTargets(EDIT);
    });

    expect(outcome.kind).toBe('ran');
    expect(result.current.actorNotice).toBeNull();
  });
});
