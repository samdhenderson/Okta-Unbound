/**
 * Tests for the merge of duplicate rules: {@link executeRuleMerge} and the
 * {@link useRuleMerge} hook that runs it through `VerbRunner`'s machine.
 *
 * What these pin:
 *
 * - **Order.** The kept rule is paused, saved and resumed before any other rule
 *   is touched; each retired rule is deactivated, then deleted. Every write goes
 *   through `runOperation`.
 * - **The rename reaches the PUT body,** with the union of groups and the
 *   conditions from the fresh read.
 * - **Nothing is written on a refusal:** rules that no longer match the same
 *   people, a set that changed since the confirm, a rule that cannot be read.
 * - **No retire before the kept rule holds the groups,** and no delete of a rule
 *   whose pause did not land.
 * - **A partial retire** names each rule Okta did not confirm, records the merge
 *   as partial, and the **Retry retiring** follow-up touches only those rules.
 * - **Attribution:** the resolved admin, or nobody, never a placeholder (`D-013`).
 *
 * The runner is the real `runBatch`, so stop-on-error behaves as shipped. The
 * undo manager and the audit store are mocked. Every identifier is fake.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { executeRuleMerge, type RuleMergeApi, type RuleMergeRequest } from './ruleMergeRun';
import { useRuleMerge, type MergeSetRequest } from './useRuleMerge';
import { planRuleMerge, type RuleMergePlan } from '../../shared/rules/ruleMerge';
import { runBatch, type RunBatchOptions } from '../../shared/scheduler/runBatch';
import { logAction } from '../../shared/undoManager';
import { auditStore } from '../../shared/storage/auditStore';
import { formatRuleForDisplay } from '../../shared/ruleUtils';
import type { OktaGroupRule } from '../../shared/types';
import type { MergeRulesMetadata } from '../../shared/undoTypes';
import type { VerbApi } from '../selection/verbs/types';
import { verbConfirmTone } from '../selection/verbs/writeConfirm';

vi.mock('../../shared/storage/auditStore', () => ({
  auditStore: { logOperation: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../../shared/undoManager', () => ({
  logAction: vi.fn().mockResolvedValue(null),
}));

const mockedLog = vi.mocked(logAction);
const mockedAudit = vi.mocked(auditStore);

const KEPT = '0prFAKEKEPT';
const EU = '0prFAKEEU';
const APAC = '0prFAKEAPAC';

/** Every request, in the order it happened. */
const calls: string[] = [];

/** A raw rule as Okta returns it; every one shares the condition. */
function raw(id: string, name: string, groupIds: string[], over: Partial<OktaGroupRule> = {}) {
  return {
    id,
    name,
    status: 'ACTIVE',
    type: 'group_rule',
    created: '',
    lastUpdated: '',
    conditions: {
      expression: { value: 'user.department=="Engineering"', type: 'urn:okta:expression:1.0' },
    },
    actions: { assignUserToGroups: { groupIds } },
    ...over,
  } satisfies OktaGroupRule;
}

/** What Okta holds, by id. Tests change it to simulate drift. */
let org: Map<string, OktaGroupRule>;

/** The default answers: every read finds Okta's copy, every write lands. */
function defaultApi() {
  api.getRawGroupRule.mockImplementation(async (id: string) => {
    calls.push(`read ${id}`);
    return org.get(id) ?? null;
  });
  api.updateGroupRule.mockImplementation(async (id: string, body: { name: string }) => {
    calls.push(`save ${id}`);
    return { kind: 'saved', rule: { ...org.get(id), ...body } as OktaGroupRule } as never;
  });
  api.activateGroupRule.mockImplementation(async (id: string) => {
    calls.push(`resume ${id}`);
    return { kind: 'done' } as never;
  });
  api.deactivateGroupRule.mockImplementation(async (id: string) => {
    calls.push(`pause ${id}`);
    return { kind: 'done' } as never;
  });
  api.deleteGroupRule.mockImplementation(async (id: string) => {
    calls.push(`delete ${id}`);
    return { kind: 'done' } as never;
  });
}

const api = {
  getRawGroupRule: vi.fn<(id: string) => Promise<OktaGroupRule | null>>(),
  updateGroupRule: vi.fn<(id: string, body: { name: string }) => Promise<never>>(),
  activateGroupRule: vi.fn<(id: string) => Promise<never>>(),
  deactivateGroupRule: vi.fn<(id: string) => Promise<never>>(),
  deleteGroupRule: vi.fn<(id: string) => Promise<never>>(),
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

const asApi = api as unknown as RuleMergeApi;

/** The plan a confirm would have shown, from what Okta holds now. */
function confirmedPlan(request: RuleMergeRequest): RuleMergePlan {
  const planned = planRuleMerge({
    raws: request.ruleIds.map((id) => org.get(id) as OktaGroupRule),
    keptRuleId: request.keptRuleId,
    nextName: request.nextName,
    takenNames: request.takenNames,
  });
  if (planned.refusal !== null) throw new Error(`unexpected refusal ${planned.refusal.kind}`);
  return planned.plan;
}

async function merge(request: RuleMergeRequest) {
  const plan = confirmedPlan(request);
  calls.length = 0;
  return executeRuleMerge(asApi, request, plan);
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  defaultApi();
  org = new Map([
    [KEPT, raw(KEPT, 'Engineering - US', ['00gFAKE1', '00gFAKE2'])],
    [EU, raw(EU, 'Engineering - EU', ['00gFAKE2', '00gFAKE3'])],
    [APAC, raw(APAC, 'Engineering - APAC', ['00gFAKE4'], { status: 'INACTIVE' })],
  ]);
  api.getCurrentUser.mockResolvedValue({
    kind: 'resolved',
    email: 'admin@example.com',
    id: '00uFAKEADMIN',
  });
});

describe('executeRuleMerge — order and body', () => {
  it('saves the kept rule before retiring anything, and pauses an active rule before deleting it', async () => {
    const result = await merge({ ruleIds: [KEPT, EU, APAC], keptRuleId: KEPT });

    expect(calls).toEqual([
      `read ${KEPT}`,
      `read ${EU}`,
      `read ${APAC}`,
      `pause ${KEPT}`,
      `save ${KEPT}`,
      `resume ${KEPT}`,
      `pause ${EU}`,
      `delete ${EU}`,
      // An inactive rule is deleted without a pause.
      `delete ${APAC}`,
    ]);
    expect(result.kind).toBe('ran');
    if (result.kind !== 'ran') return;
    expect(result.kept).toBe('saved');
    expect(result.retired.map((r) => r.outcome)).toEqual(['retired', 'retired']);
    // Every write and every read went through the tracked runner.
    expect(api.runOperation).toHaveBeenCalledTimes(2);
  });

  it('sends the union of groups, the fresh conditions and the new name in one PUT', async () => {
    await merge({ ruleIds: [KEPT, EU], keptRuleId: KEPT, nextName: '  Engineering - all ' });

    expect(api.updateGroupRule).toHaveBeenCalledTimes(1);
    const [, body] = api.updateGroupRule.mock.calls[0];
    expect(body).toEqual({
      type: 'group_rule',
      name: 'Engineering - all',
      conditions: org.get(KEPT)?.conditions,
      actions: { assignUserToGroups: { groupIds: ['00gFAKE1', '00gFAKE2', '00gFAKE3'] } },
    });
  });

  it('retires without touching the kept rule when it already holds every group', async () => {
    org.set(EU, raw(EU, 'Engineering - EU', ['00gFAKE2']));
    const result = await merge({ ruleIds: [KEPT, EU], keptRuleId: KEPT });

    expect(calls).toEqual([`read ${KEPT}`, `read ${EU}`, `pause ${EU}`, `delete ${EU}`]);
    expect(result.kind === 'ran' && result.kept).toBe('untouched');
  });
});

describe('executeRuleMerge — refusals write nothing', () => {
  it('refuses when a rule changed after the confirm', async () => {
    const request = { ruleIds: [KEPT, EU], keptRuleId: KEPT };
    const plan = confirmedPlan(request);
    org.set(EU, raw(EU, 'Engineering - EU', ['00gFAKE2', '00gFAKE9']));

    const result = await executeRuleMerge(asApi, request, plan);

    expect(result).toEqual({ kind: 'changed-since' });
    expect(api.updateGroupRule).not.toHaveBeenCalled();
    expect(api.deleteGroupRule).not.toHaveBeenCalled();
    expect(mockedAudit.logOperation).not.toHaveBeenCalled();
  });

  it('refuses when the rules no longer match the same people', async () => {
    const request = { ruleIds: [KEPT, EU], keptRuleId: KEPT };
    const plan = confirmedPlan(request);
    org.set(
      EU,
      raw(EU, 'Engineering - EU', ['00gFAKE3'], {
        conditions: {
          expression: { value: 'user.department=="Engineering"', type: 'x' },
          people: { users: { exclude: ['00uFAKE1'] } },
        },
      }),
    );

    const result = await executeRuleMerge(asApi, request, plan);

    expect(result).toEqual({ kind: 'refused', refusal: { kind: 'not-identical' } });
    expect(api.deactivateGroupRule).not.toHaveBeenCalled();
  });

  it('refuses when a rule cannot be re-read', async () => {
    const request = { ruleIds: [KEPT, EU], keptRuleId: KEPT };
    const plan = confirmedPlan(request);
    org.delete(EU);

    const result = await executeRuleMerge(asApi, request, plan);

    expect(result).toEqual({ kind: 'unreadable', unread: 1, total: 2 });
    expect(api.deactivateGroupRule).not.toHaveBeenCalled();
  });
});

describe('executeRuleMerge — misses', () => {
  it('stops everything when the kept rule cannot be paused', async () => {
    api.deactivateGroupRule.mockImplementationOnce(async (id: string) => {
      calls.push(`pause ${id}`);
      return { kind: 'failed', error: 'Okta said no' } as never;
    });
    const result = await merge({ ruleIds: [KEPT, EU], keptRuleId: KEPT });

    expect(calls).toEqual([`read ${KEPT}`, `read ${EU}`, `pause ${KEPT}`]);
    expect(result.kind === 'ran' && result.kept).toBe('rejected');
  });

  it('resumes the kept rule after a rejected save, and retires nothing', async () => {
    api.updateGroupRule.mockImplementationOnce(async (id: string) => {
      calls.push(`save ${id}`);
      return { kind: 'failed', error: 'SENTINEL-errorSummary', status: 403 } as never;
    });
    const result = await merge({ ruleIds: [KEPT, EU], keptRuleId: KEPT });

    expect(calls).toEqual([
      `read ${KEPT}`,
      `read ${EU}`,
      `pause ${KEPT}`,
      `save ${KEPT}`,
      `resume ${KEPT}`,
    ]);
    if (result.kind !== 'ran') throw new Error('expected a run');
    expect(result.kept).toBe('rejected');
    // Retargeted: a coded outcome, never Okta's text.
    expect(result.keptError).toBe('refused (403)');
    const audited = mockedAudit.logOperation.mock.calls[0]?.[0];
    expect(audited?.details.errorMessages).toEqual(['refused (403)']);
    expect(JSON.stringify(audited)).not.toContain('SENTINEL');
    expect(result.keptStatus).toBe('as-before');
    expect(result.retired.map((r) => r.outcome)).toEqual(['not-run']);
    // Nothing changed, so no history entry; the attempt is still audited.
    expect(mockedLog).not.toHaveBeenCalled();
    expect(mockedAudit.logOperation.mock.calls[0][0].result).toBe('failed');
  });

  it('does not delete a rule whose pause Okta did not confirm', async () => {
    api.deactivateGroupRule.mockImplementation(async (id: string) => {
      calls.push(`pause ${id}`);
      return (id === EU ? { kind: 'unknown', error: 'not confirmed' } : { kind: 'done' }) as never;
    });
    const result = await merge({ ruleIds: [KEPT, EU, APAC], keptRuleId: KEPT });

    expect(calls).not.toContain(`delete ${EU}`);
    expect(calls).toContain(`delete ${APAC}`);
    if (result.kind !== 'ran') throw new Error('expected a run');
    expect(result.retired.map((r) => [r.rule.id, r.outcome])).toEqual([
      [EU, 'unknown'],
      [APAC, 'retired'],
    ]);
  });
});

describe('executeRuleMerge — recording', () => {
  it('records a partial retire with the old and new names, and the rule left behind', async () => {
    api.deleteGroupRule.mockImplementation(async (id: string) => {
      calls.push(`delete ${id}`);
      return (
        id === APAC ? { kind: 'unknown', error: 'not confirmed' } : { kind: 'done' }
      ) as never;
    });
    await merge({ ruleIds: [KEPT, EU, APAC], keptRuleId: KEPT, nextName: 'Engineering - all' });

    expect(mockedLog).toHaveBeenCalledTimes(1);
    const [description, metadata, status] = mockedLog.mock.calls[0];
    expect(status).toBe('partial');
    expect(description).toContain('renamed from Engineering - US');
    const merge_ = metadata as MergeRulesMetadata;
    expect(merge_.type).toBe('CONSOLIDATE_RULE');
    expect(merge_.before.name).toBe('Engineering - US');
    expect(merge_.after.name).toBe('Engineering - all');
    expect(merge_.retiredRules.map((r) => r.id)).toEqual([EU]);
    expect(merge_.unretiredRules).toEqual([{ id: APAC, name: 'Engineering - APAC' }]);

    const audit = mockedAudit.logOperation.mock.calls[0][0];
    expect(audit.action).toBe('merge_rules');
    expect(audit.result).toBe('partial');
    expect(audit.performedBy).toBe('admin@example.com');
    expect(audit.actorResolution).toBe('resolved');
  });

  it('records no actor, and still merges, when the admin cannot be named', async () => {
    api.getCurrentUser.mockResolvedValue({ kind: 'unavailable', reason: 'threw' });
    const result = await merge({ ruleIds: [KEPT, EU], keptRuleId: KEPT });

    const audit = mockedAudit.logOperation.mock.calls[0][0];
    expect(audit.performedBy).toBeNull();
    expect(audit.actorResolution).toBe('unavailable');
    expect(result.kind === 'ran' && result.kept).toBe('saved');
  });
});

describe('useRuleMerge — the run and its retry', () => {
  it('offers Retry retiring for the rule left behind, and the retry touches only that rule', async () => {
    let apacDeletes = 0;
    api.deleteGroupRule.mockImplementation(async (id: string) => {
      calls.push(`delete ${id}`);
      if (id === APAC && apacDeletes++ === 0) {
        return { kind: 'unknown', error: 'not confirmed' } as never;
      }
      return { kind: 'done' } as never;
    });
    const onSettled = vi.fn();
    const { result } = renderHook(() =>
      useRuleMerge({
        api: api as unknown as VerbApi,
        groupName: () => undefined,
        onSettled,
      }),
    );
    const request: MergeSetRequest = {
      setKey: 'mergeable:set',
      ruleIds: [KEPT, EU, APAC],
      keptRuleId: KEPT,
      rules: [...org.values()].map((rule) => formatRuleForDisplay(rule)),
    };

    act(() => result.current.startMerge(request));
    await waitFor(() => expect(result.current.run.stage).toBe('confirm'));
    expect(result.current.run.verb?.label).toBe('Merge and retire 2 rules');
    const verb = result.current.run.verb;
    expect(verb && verbConfirmTone(verb)).toBe('danger');

    act(() => result.current.run.confirm());
    await waitFor(() => expect(result.current.run.stage).toBe('results'));
    const outcome = result.current.run.outcome;
    expect(outcome?.lines).toContain(
      'Engineering - APAC: retirement unknown. Okta didn’t confirm it.',
    );
    expect(outcome?.followUps?.map((f) => f.label)).toEqual(['Retry retiring Engineering - APAC']);
    expect(onSettled).toHaveBeenCalledTimes(1);

    // Okta has the merged rule now; EU is gone, APAC may or may not be.
    org.set(KEPT, raw(KEPT, 'Engineering - US', ['00gFAKE1', '00gFAKE2', '00gFAKE3', '00gFAKE4']));
    org.delete(EU);
    calls.length = 0;
    api.updateGroupRule.mockClear();

    act(() => outcome?.followUps?.[0].run());
    await waitFor(() => expect(result.current.run.stage).toBe('confirm'));
    expect(result.current.run.verb?.label).toBe('Retire 1 rule');
    act(() => result.current.run.confirm());
    await waitFor(() => expect(result.current.run.stage).toBe('results'));

    const writes = calls.filter((call) => !call.startsWith('read'));
    expect(writes).toEqual([`delete ${APAC}`]);
    expect(api.updateGroupRule).not.toHaveBeenCalled();
    expect(result.current.merged).toEqual([
      expect.objectContaining({
        setKey: 'mergeable:set',
        retiredNames: ['Engineering - EU', 'Engineering - APAC'],
        unretiredNames: [],
      }),
    ]);
  });
});
