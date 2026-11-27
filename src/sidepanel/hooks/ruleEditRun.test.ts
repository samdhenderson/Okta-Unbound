/**
 * Tests for {@link executeRuleEdit} and {@link executeRuleCreate} — the writes
 * of a group rule's definition.
 *
 * What these pin:
 *
 * - **Step order per status.** Active: pause → save → resume. Inactive: save.
 *   Inactive asked to activate: save → resume.
 * - **Changed-since refusal**, now including the expression byte for byte.
 * - **Three-state steps.** A save Okta never confirmed is `unknown`, never a
 *   rejection; a missed pause halts; a missed save on an active rule still
 *   resumes it, and on an inactive one asked to activate halts before the resume.
 * - **Recording.** `UPDATE_RULE_CONDITION` + `update_rule_condition` when the
 *   expression changed, the target types otherwise; a create is audit-only.
 * - **Logging carries no expression, name or group id.**
 *
 * The runner is the real `runBatch`, so `stopOnError` behaves as shipped. The
 * undo manager, the audit store and the logger are mocked. All identifiers are fake.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  executeRuleCreate,
  executeRuleEdit,
  type RuleCreateApi,
  type RuleCreateResult,
  type RuleEditApi,
  type RuleEditInput,
  type RuleEditResult,
} from './ruleEditRun';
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

// Every logger line from every module, so the leak check sees all of them.
const { logLines } = vi.hoisted(() => ({ logLines: [] as unknown[][] }));
vi.mock('../../shared/utils/logger', () => ({
  createLogger: () => {
    const record = (...args: unknown[]) => {
      logLines.push(args);
    };
    return {
      debug: record,
      debugLazy: (thunk: () => unknown[]) => record(...thunk()),
      isDebugEnabled: () => true,
      info: record,
      warn: record,
      error: record,
    };
  },
}));

const mockedLog = vi.mocked(logAction);
const mockedAudit = vi.mocked(auditStore);

const RULE_ID = '0prFAKERULE1';
const NAME = 'FakeRuleName Engineering';
const LOADED = 'user.department=="FakeDeptEng"';
const NEXT = 'user.department=="FakeDeptEng" OR user.title=="FakeTitleX"';
/** What Okta hands back on save: its own spacing, so `after` must come from here. */
const RETURNED = 'user.department == "FakeDeptEng" OR user.title == "FakeTitleX"';

/** Every write, in the order it happened. */
const calls: string[] = [];

/** A raw rule as Okta returns it. */
function rawRule(over: Partial<OktaGroupRule> = {}): OktaGroupRule {
  return {
    id: RULE_ID,
    name: NAME,
    status: 'ACTIVE',
    type: 'group_rule',
    created: '',
    lastUpdated: '',
    conditions: {
      expression: { value: LOADED, type: 'urn:okta:expression:1.0' },
      people: { users: { exclude: ['00uFAKEEXCLUDED'] } },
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
  createGroupRule: vi.fn(),
  getCurrentUser: vi.fn(),
  runOperation: vi.fn(
    (
      _name: string,
      items: unknown[],
      task: (item: unknown, index: number) => Promise<unknown>,
      options?: RunBatchOptions<unknown>,
    ) => runBatch(items, task, options),
  ),
};

const editApi = api as unknown as RuleEditApi;
const createApi = api as unknown as RuleCreateApi;

/** The condition edit most tests run. */
const EDIT: RuleEditInput = {
  ruleId: RULE_ID,
  expected: { groupIds: ['00gFAKE1', '00gFAKE2'], name: NAME, expression: LOADED },
  next: { expression: NEXT },
};

/** Narrow to the ran shape, failing the test otherwise. */
function ran(result: RuleEditResult) {
  if (result.kind !== 'ran') throw new Error(`expected a run, got ${result.kind}`);
  return result;
}

/** Narrow a create to the ran shape. */
function ranCreate(result: RuleCreateResult) {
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
  logLines.length = 0;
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
  api.updateGroupRule.mockImplementation(async (_id: string, body: OktaGroupRule) => {
    calls.push('save');
    const sent = body.conditions?.expression?.value;
    return {
      kind: 'saved',
      rule: rawRule({
        status: 'INACTIVE',
        name: body.name,
        actions: body.actions,
        conditions: {
          ...body.conditions,
          expression: { value: sent === NEXT ? RETURNED : (sent ?? ''), type: 'x' },
        },
      }),
    };
  });
  api.activateGroupRule.mockImplementation(async () => {
    calls.push('resume');
    return { kind: 'done' };
  });
  api.createGroupRule.mockImplementation(
    async (body: Pick<OktaGroupRule, 'name' | 'conditions' | 'actions'>) => {
      calls.push('create');
      return { success: true, rule: rawRule({ id: '0prFAKENEW', status: 'INACTIVE', ...body }) };
    },
  );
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

describe('executeRuleEdit — step order', () => {
  it('pauses, saves and resumes an active rule, keeping the exclusions Okta holds', async () => {
    const onStep = vi.fn();

    const result = ran(await executeRuleEdit(editApi, { ...EDIT, onStep }));

    expect(calls).toEqual(['pause', 'save', 'resume']);
    expect(api.updateGroupRule).toHaveBeenCalledWith(RULE_ID, {
      type: 'group_rule',
      name: NAME,
      conditions: {
        expression: { type: 'urn:okta:expression:1.0', value: NEXT },
        people: { users: { exclude: ['00uFAKEEXCLUDED'] } },
      },
      actions: { assignUserToGroups: { groupIds: ['00gFAKE1', '00gFAKE2'] } },
    });
    expect(api.runOperation.mock.calls[0][0]).toBe('Save rule condition');
    expect(api.runOperation.mock.calls[0][3]).toMatchObject({ concurrency: 1 });
    expect(result.definition).toBe('saved');
    expect(result.ruleStatus).toBe('as-before');
    expect(result.expressionChanged).toBe(true);
    expect(onStep.mock.calls).toEqual([
      ['pause', 'active'],
      ['pause', 'done'],
      ['save', 'active'],
      ['save', 'done'],
      ['resume', 'active'],
      ['resume', 'done'],
    ]);
  });

  it('takes `after` from what Okta returned on save, not from what was sent', async () => {
    const result = ran(await executeRuleEdit(editApi, EDIT));

    expect(result.before.expression).toBe(LOADED);
    expect(result.after.expression).toBe(RETURNED);
  });

  it('only saves an inactive rule', async () => {
    api.getRawGroupRule.mockResolvedValue(rawRule({ status: 'INACTIVE' }));

    const result = ran(await executeRuleEdit(editApi, EDIT));

    expect(calls).toEqual(['save']);
    expect(result.ruleStatus).toBe('as-before');
    expect(onlyAuditEntry().result).toBe('success');
  });

  it('saves then turns on an inactive rule asked to activate', async () => {
    api.getRawGroupRule.mockResolvedValue(rawRule({ status: 'INACTIVE' }));

    const result = ran(await executeRuleEdit(editApi, { ...EDIT, activate: true }));

    expect(calls).toEqual(['save', 'resume']);
    expect(result.definition).toBe('saved');
    expect(result.ruleStatus).toBe('activated');
    expect(onlyAuditEntry().result).toBe('success');
  });

  it('reports an asked-for activation that Okta rejected as status unchanged, and partial', async () => {
    api.getRawGroupRule.mockResolvedValue(rawRule({ status: 'INACTIVE' }));
    api.activateGroupRule.mockResolvedValue({
      kind: 'failed',
      error: 'SENTINEL-errorSummary',
      status: 403,
    });

    const result = ran(await executeRuleEdit(editApi, { ...EDIT, activate: true }));

    expect(result.definition).toBe('saved');
    expect(result.ruleStatus).toBe('as-before');
    expect(result.steps[1]).toEqual({
      step: 'resume',
      status: 'rejected',
      error: 'refused (403)',
      httpStatus: 403,
    });
    expect(onlyAuditEntry().result).toBe('partial');
  });

  it('does not turn on an inactive rule whose save was rejected', async () => {
    api.getRawGroupRule.mockResolvedValue(rawRule({ status: 'INACTIVE' }));
    api.updateGroupRule.mockResolvedValue({ kind: 'failed', error: 'Invalid expression' });

    const result = ran(await executeRuleEdit(editApi, { ...EDIT, activate: true }));

    expect(api.activateGroupRule).not.toHaveBeenCalled();
    expect(result.steps.map((s) => s.status)).toEqual(['rejected', 'not-run']);
    expect(result.definition).toBe('unchanged');
    expect(result.ruleStatus).toBe('as-before');
    expect(onlyAuditEntry().result).toBe('failed');
  });
});

describe('executeRuleEdit — a missed step', () => {
  it('records a reason code in the audit entry, never Okta\u2019s own text', async () => {
    api.updateGroupRule.mockResolvedValue({
      kind: 'failed',
      error: 'SENTINEL-errorSummary',
      status: 403,
    });

    ran(await executeRuleEdit(editApi, EDIT));

    expect(onlyAuditEntry().details.errorMessages).toEqual(['save: refused (403)']);
  });

  it('records an unconfirmed step as no answer in the audit entry', async () => {
    api.updateGroupRule.mockResolvedValue({ kind: 'unknown', error: 'SENTINEL-unconfirmed' });

    ran(await executeRuleEdit(editApi, EDIT));

    const messages = onlyAuditEntry().details.errorMessages;
    expect(messages).toEqual(['save: no answer']);
  });

  it('halts when the pause is rejected: nothing saved, nothing resumed, no history', async () => {
    api.deactivateGroupRule.mockResolvedValue({ kind: 'failed', error: 'Forbidden' });

    const result = ran(await executeRuleEdit(editApi, EDIT));

    expect(api.updateGroupRule).not.toHaveBeenCalled();
    expect(api.activateGroupRule).not.toHaveBeenCalled();
    expect(result.steps.map((s) => s.status)).toEqual(['rejected', 'not-run', 'not-run']);
    expect(result.definition).toBe('unchanged');
    expect(result.entry).toBeNull();
    expect(mockedLog).not.toHaveBeenCalled();
    expect(onlyAuditEntry().result).toBe('failed');
  });

  it('still resumes an active rule whose save was rejected, leaving it as found', async () => {
    api.updateGroupRule.mockResolvedValue({ kind: 'failed', error: 'Invalid expression' });

    const result = ran(await executeRuleEdit(editApi, EDIT));

    expect(calls).toEqual(['pause', 'resume']);
    expect(result.definition).toBe('unchanged');
    expect(result.ruleStatus).toBe('as-before');
    expect(result.after).toEqual(result.before);
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it('reports the rule left paused when both the save and the resume were rejected', async () => {
    api.updateGroupRule.mockResolvedValue({ kind: 'failed', error: 'Invalid expression' });
    api.activateGroupRule.mockResolvedValue({ kind: 'failed', error: 'Forbidden' });

    const result = ran(await executeRuleEdit(editApi, EDIT));

    expect(result.definition).toBe('unchanged');
    expect(result.ruleStatus).toBe('paused');
    expect(onlyAuditEntry().result).toBe('partial');
  });

  it('reports an unconfirmed save as unknown — never as failed — and records it partial', async () => {
    api.updateGroupRule.mockResolvedValue({ kind: 'unknown', error: 'not confirmed' });

    const result = ran(await executeRuleEdit(editApi, EDIT));

    expect(result.definition).toBe('unknown');
    expect(result.steps[1]).toEqual({ step: 'save', status: 'unknown', error: 'no answer' });
    expect(result.after.expression).toBe(NEXT);
    expect(mockedLog.mock.calls[0][2]).toBe('partial');
    expect(onlyAuditEntry().result).toBe('partial');
  });

  it('treats a save that threw unclassified as unknown, not rejected', async () => {
    api.updateGroupRule.mockRejectedValue(new Error('port closed'));

    const result = ran(await executeRuleEdit(editApi, EDIT));

    expect(result.steps[1].status).toBe('unknown');
    expect(result.definition).toBe('unknown');
  });
});

describe('executeRuleEdit — refusals before any write', () => {
  it('refuses when the expression changed since it was loaded, byte for byte', async () => {
    api.getRawGroupRule.mockResolvedValue(
      rawRule({
        conditions: { expression: { value: `${LOADED} `, type: 'urn:okta:expression:1.0' } },
      }),
    );

    const result = await executeRuleEdit(editApi, EDIT);

    expect(result).toMatchObject({
      kind: 'changed-since',
      expressionChanged: true,
      nameChanged: false,
      added: [],
      removed: [],
    });
    expect(calls).toEqual([]);
    expect(api.getCurrentUser).not.toHaveBeenCalled();
    expect(mockedLog).not.toHaveBeenCalled();
    expect(mockedAudit.logOperation).not.toHaveBeenCalled();
  });

  it('refuses a rule loaded without an expression that has one now', async () => {
    const result = await executeRuleEdit(editApi, {
      ...EDIT,
      expected: { ...EDIT.expected, expression: null },
    });

    expect(result).toMatchObject({ kind: 'changed-since', expressionChanged: true });
  });

  it('does not check the expression when the caller did not give one', async () => {
    api.getRawGroupRule.mockResolvedValue(
      rawRule({ conditions: { expression: { value: 'user.x=="y"', type: 'x' } } }),
    );

    const result = await executeRuleEdit(editApi, {
      ruleId: RULE_ID,
      expected: { groupIds: ['00gFAKE1', '00gFAKE2'] },
      next: { groupIds: ['00gFAKE1'] },
    });

    expect(result.kind).toBe('ran');
  });

  it('refuses when the groups changed since', async () => {
    api.getRawGroupRule.mockResolvedValue(
      rawRule({ actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } } }),
    );

    expect(await executeRuleEdit(editApi, EDIT)).toMatchObject({
      kind: 'changed-since',
      removed: ['00gFAKE2'],
      expressionChanged: false,
    });
  });

  it('refuses when the rule cannot be re-read', async () => {
    api.getRawGroupRule.mockResolvedValue(null);

    expect(await executeRuleEdit(editApi, EDIT)).toEqual({ kind: 'unreadable' });
    expect(calls).toEqual([]);
  });

  it('blocks an unparseable condition before any write', async () => {
    expect(
      await executeRuleEdit(editApi, { ...EDIT, next: { expression: 'user.department ==' } }),
    ).toEqual({ kind: 'blocked', reason: 'expression-unparseable' });
    expect(calls).toEqual([]);
  });
});

describe('executeRuleEdit — recording', () => {
  it('records a condition edit as UPDATE_RULE_CONDITION, both sides whole', async () => {
    await executeRuleEdit(editApi, { ...EDIT, undoOfActionId: 'action_original' });

    expect(mockedLog.mock.calls[0][1]).toEqual({
      type: 'UPDATE_RULE_CONDITION',
      ruleId: RULE_ID,
      ruleName: NAME,
      undoOfActionId: 'action_original',
      before: { groupIds: ['00gFAKE1', '00gFAKE2'], name: NAME, expression: LOADED },
      after: { groupIds: ['00gFAKE1', '00gFAKE2'], name: NAME, expression: RETURNED },
    });
    expect(mockedLog.mock.calls[0][2]).toBe('completed');
    const audit = onlyAuditEntry();
    expect(audit.action).toBe('update_rule_condition');
    expect(audit.performedBy).toBe('admin@example.com');
    expect(audit.details.apiRequestCount).toBe(4);
  });

  it('keeps the target types for an edit that leaves the expression alone', async () => {
    await executeRuleEdit(editApi, {
      ...EDIT,
      next: { groupIds: ['00gFAKE1'], expression: LOADED },
    });

    expect(mockedLog.mock.calls[0][1]).toEqual({
      type: 'UPDATE_RULE_TARGETS',
      ruleId: RULE_ID,
      before: { groupIds: ['00gFAKE1', '00gFAKE2'], name: NAME },
      after: { groupIds: ['00gFAKE1'], name: NAME },
    });
    expect(onlyAuditEntry().action).toBe('update_rule_targets');
    expect(api.runOperation.mock.calls[0][0]).toBe('Save rule target groups');
  });

  it('attributes the audit entry to nobody, never a placeholder, when no admin is resolved', async () => {
    api.getCurrentUser.mockResolvedValue({ kind: 'unavailable', reason: 'failed' });

    await executeRuleEdit(editApi, EDIT);

    expect(calls).toEqual(['pause', 'save', 'resume']);
    const audit = onlyAuditEntry();
    expect(audit.performedBy).toBeNull();
    expect(audit.actorResolution).toBe('unavailable');
  });
});

describe('executeRuleCreate', () => {
  const CREATE = { name: NAME, groupIds: ['00gFAKE1'], expression: NEXT };

  it('creates an inactive rule and records it in the audit trail only', async () => {
    const result = ranCreate(await executeRuleCreate(createApi, CREATE));

    expect(calls).toEqual(['create']);
    expect(api.createGroupRule).toHaveBeenCalledWith({
      type: 'group_rule',
      name: NAME,
      conditions: { expression: { type: 'urn:okta:expression:1.0', value: NEXT } },
      actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } },
    });
    expect(result.created).toBe('created');
    expect(result.ruleStatus).toBe('inactive');
    expect(result.rule?.id).toBe('0prFAKENEW');
    expect(mockedLog).not.toHaveBeenCalled();
    const audit = onlyAuditEntry();
    expect(audit.action).toBe('create_rule');
    expect(audit.result).toBe('success');
    expect(audit.details.apiRequestCount).toBe(1);
  });

  it('creates then turns on the rule when asked to activate', async () => {
    const onStep = vi.fn();

    const result = ranCreate(
      await executeRuleCreate(createApi, { ...CREATE, activate: true, onStep }),
    );

    expect(calls).toEqual(['create', 'resume']);
    expect(api.activateGroupRule).toHaveBeenCalledWith('0prFAKENEW');
    expect(result.ruleStatus).toBe('active');
    expect(onStep.mock.calls).toEqual([
      ['create', 'active'],
      ['create', 'done'],
      ['resume', 'active'],
      ['resume', 'done'],
    ]);
    expect(onlyAuditEntry().result).toBe('success');
  });

  it('reports a created rule whose activation was rejected as inactive, and partial', async () => {
    api.activateGroupRule.mockResolvedValue({ kind: 'failed', error: 'Forbidden' });

    const result = ranCreate(await executeRuleCreate(createApi, { ...CREATE, activate: true }));

    expect(result.created).toBe('created');
    expect(result.ruleStatus).toBe('inactive');
    expect(onlyAuditEntry().result).toBe('partial');
  });

  it('records the create refusal as a reason code in the audit entry', async () => {
    api.createGroupRule.mockResolvedValue({
      success: false,
      error: 'SENTINEL-errorSummary',
      status: 500,
    });

    ranCreate(await executeRuleCreate(createApi, { ...CREATE, activate: true }));

    expect(onlyAuditEntry().details.errorMessages).toEqual(['create: failed']);
  });

  it('turns nothing on when Okta refused the create', async () => {
    api.createGroupRule.mockResolvedValue({ success: false, error: 'Name taken' });

    const result = ranCreate(await executeRuleCreate(createApi, { ...CREATE, activate: true }));

    expect(api.activateGroupRule).not.toHaveBeenCalled();
    expect(result.steps).toEqual([
      { step: 'create', status: 'rejected', error: 'failed' },
      { step: 'resume', status: 'not-run' },
    ]);
    expect(result.created).toBe('not-created');
    expect(result.ruleStatus).toBeNull();
    expect(onlyAuditEntry().result).toBe('failed');
  });

  it('carries the structured validation rejection onto the create step', async () => {
    api.createGroupRule.mockResolvedValue({
      success: false,
      error: 'prose',
      status: 400,
      rejection: 'validation',
    });

    const result = ranCreate(await executeRuleCreate(createApi, { ...CREATE, activate: false }));

    expect(result.steps[0]).toMatchObject({
      step: 'create',
      status: 'rejected',
      httpStatus: 400,
      rejection: 'validation',
    });
  });

  it('reports a create Okta accepted with an unreadable response as unknown, never as refused', async () => {
    api.createGroupRule.mockResolvedValue({
      success: false,
      error: 'Created rule response was not in the expected shape',
      landed: true,
    });

    const result = ranCreate(await executeRuleCreate(createApi, CREATE));

    expect(result.created).toBe('unknown');
    expect(result.steps[0].status).toBe('unknown');
    expect(onlyAuditEntry().result).toBe('partial');
  });

  it('reports a create whose transport threw as unknown', async () => {
    api.createGroupRule.mockRejectedValue(new Error('port closed'));

    const result = ranCreate(await executeRuleCreate(createApi, CREATE));

    expect(result.created).toBe('unknown');
  });

  it('blocks an empty condition before any write', async () => {
    expect(await executeRuleCreate(createApi, { ...CREATE, expression: '  ' })).toEqual({
      kind: 'blocked',
      reason: 'expression-empty',
    });
    expect(calls).toEqual([]);
    expect(mockedAudit.logOperation).not.toHaveBeenCalled();
  });
});

describe('logging', () => {
  /** Every string a log line could carry, flattened. */
  const logged = () => JSON.stringify(logLines);

  it('never logs the expression, the rule name or a group id — on success, refusal or miss', async () => {
    await executeRuleEdit(editApi, EDIT);
    api.updateGroupRule.mockResolvedValue({ kind: 'failed', error: 'Invalid expression' });
    await executeRuleEdit(editApi, EDIT);
    api.getRawGroupRule.mockResolvedValue(
      rawRule({ conditions: { expression: { value: `${LOADED} `, type: 'x' } } }),
    );
    await executeRuleEdit(editApi, EDIT);
    await executeRuleCreate(createApi, { name: NAME, groupIds: ['00gFAKE1'], expression: NEXT });

    expect(logLines.length).toBeGreaterThan(0);
    const text = logged();
    for (const secret of ['FakeDeptEng', 'FakeTitleX', 'FakeRuleName', '00gFAKE']) {
      expect(text).not.toContain(secret);
    }
    // Identifiers and outcomes are what it does carry.
    expect(text).toContain(RULE_ID);
  });
});
