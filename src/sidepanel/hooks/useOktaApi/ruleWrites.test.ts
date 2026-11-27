/**
 * Tests for the group-rule write operations factory.
 *
 * These pin the request shape (endpoint / method / body) each operation sends,
 * plus the transformed result on success, on `success: false`, and on a
 * validation failure at the boundary. Update, delete and the lifecycle calls
 * answer in three states: a throw from a write is `'unknown'`, never `'failed'`,
 * because the write may already have applied.
 *
 * They also pin this layer's one non-transport effect: a write that reaches Okta
 * invalidates the panel's org-rules source, and a write that does not leaves it
 * alone. `noteRuleWrite` is mocked, so what is pinned is the invalidation call;
 * what it does to the next read is pinned in
 * `fetchGroupRulesRequest.orgRules.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRuleWriteOperations } from './ruleWrites';
import type { CoreApi } from './core';
import type { CreateRulePayload } from '../../../shared/rules/consolidation';
import type { UpdateRulePayload } from '../../../shared/rules/ruleTargets';
import { makeFakeCore } from '@/test/factories/coreApi';

const noteRuleWrite = vi.hoisted(() => vi.fn());

vi.mock('../fetchGroupRulesRequest', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../fetchGroupRulesRequest')>()),
  noteRuleWrite,
}));

beforeEach(() => {
  vi.clearAllMocks();
  noteRuleWrite.mockResolvedValue(undefined);
});

/** Build a fake CoreApi whose transport is fully mocked. */
const makeCore = (overrides: Partial<CoreApi> = {}): CoreApi =>
  makeFakeCore({
    makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: {} }),
    ...overrides,
  });

/** A schema-valid raw group rule with obviously-fake identifiers. */
function validRule(overrides: Record<string, unknown> = {}) {
  return {
    id: '0prFAKERULE',
    name: 'Contractors',
    status: 'INACTIVE',
    type: 'group_rule',
    conditions: {
      expression: { value: 'user.department=="Eng"', type: 'urn:okta:expression:1.0' },
    },
    actions: { assignUserToGroups: { groupIds: ['00gFAKEGROUP'] } },
    ...overrides,
  };
}

/** A valid CreateRulePayload with fake data. */
function createPayload(): CreateRulePayload {
  return {
    type: 'group_rule',
    name: 'Contractors (consolidated)',
    conditions: {
      expression: { value: 'user.department=="Eng"', type: 'urn:okta:expression:1.0' },
    },
    actions: { assignUserToGroups: { groupIds: ['00gFAKEGROUP'] } },
  };
}

describe('getRawGroupRule', () => {
  it('requests the rule by id and returns the validated rule on success', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: validRule() }),
    });
    const { getRawGroupRule } = createRuleWriteOperations(core);

    const rule = await getRawGroupRule('0prFAKERULE');

    expect(core.makeApiRequest).toHaveBeenCalledWith('/api/v1/groups/rules/0prFAKERULE', {
      reason: 'Fetch raw group rule for consolidation',
    });
    expect(rule).toMatchObject({ id: '0prFAKERULE', name: 'Contractors', status: 'INACTIVE' });
  });

  it('returns null when the request is unsuccessful', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false, error: 'nope' }),
    });
    const { getRawGroupRule } = createRuleWriteOperations(core);

    expect(await getRawGroupRule('0prFAKERULE')).toBeNull();
  });

  it('returns null when the response has no data', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: undefined }),
    });
    const { getRawGroupRule } = createRuleWriteOperations(core);

    expect(await getRawGroupRule('0prFAKERULE')).toBeNull();
  });

  it('returns null when the payload fails zod validation', async () => {
    const core = makeCore({
      // Missing required `status` → schema rejects it.
      makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: { id: 'x', name: 'y' } }),
    });
    const { getRawGroupRule } = createRuleWriteOperations(core);

    expect(await getRawGroupRule('0prFAKERULE')).toBeNull();
  });
});

describe('createGroupRule', () => {
  it('POSTs the payload and returns the created rule on success', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: validRule() }),
    });
    const { createGroupRule } = createRuleWriteOperations(core);
    const payload = createPayload();

    const result = await createGroupRule(payload);

    expect(core.makeApiRequest).toHaveBeenCalledWith('/api/v1/groups/rules', {
      method: 'POST',
      body: payload,
      reason: 'Create consolidated group rule',
    });
    expect(result.success).toBe(true);
    expect(result.rule).toMatchObject({ id: '0prFAKERULE', name: 'Contractors' });
  });

  it('returns the transport error when creation fails', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false, error: 'duplicate name' }),
    });
    const { createGroupRule } = createRuleWriteOperations(core);

    const result = await createGroupRule(createPayload());

    expect(result).toEqual({ success: false, error: 'duplicate name' });
  });

  it('classifies a refused create from the structured status and errorCode only', async () => {
    const refused = (status: number, data: unknown) =>
      createRuleWriteOperations(
        makeCore({
          makeApiRequest: vi
            .fn()
            .mockResolvedValue({ success: false, error: 'prose', status, data }),
        }),
      ).createGroupRule(createPayload());

    expect(await refused(400, { errorCode: 'E0000001', errorSummary: 'x' })).toMatchObject({
      status: 400,
      rejection: 'validation',
    });
    // Another code, another status, or prose that merely sounds like validation:
    // no classification.
    expect((await refused(400, { errorCode: 'E0000009' })).rejection).toBeUndefined();
    expect((await refused(403, { errorCode: 'E0000001' })).rejection).toBeUndefined();
    expect(
      (
        await refused(400, {
          errorSummary: 'Api validation failed: name',
          errorCauses: [{ errorSummary: 'name: Group rule name already in use' }],
        })
      ).rejection,
    ).toBeUndefined();
  });

  it('falls back to a default error message when none is provided', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false }),
    });
    const { createGroupRule } = createRuleWriteOperations(core);

    const result = await createGroupRule(createPayload());

    expect(result).toEqual({ success: false, error: 'Failed to create rule' });
  });

  it('returns a shape error when the created-rule response fails validation', async () => {
    const core = makeCore({
      // success but malformed body → zod rejects, caught and surfaced.
      makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: { id: 'x' } }),
    });
    const { createGroupRule } = createRuleWriteOperations(core);

    const result = await createGroupRule(createPayload());

    expect(result).toEqual({
      success: false,
      error: 'Created rule response was not in the expected shape',
      landed: true,
    });
  });
});

/** A full update body with fake data. */
function updateBody(): UpdateRulePayload {
  return {
    type: 'group_rule',
    name: 'Contractors',
    conditions: {
      expression: { value: 'user.department=="Eng"', type: 'urn:okta:expression:1.0' },
    },
    actions: { assignUserToGroups: { groupIds: ['00gFAKEGROUP', '00gFAKEGROUP2'] } },
  };
}

describe('updateGroupRule', () => {
  it('PUTs the whole body to the rule and returns the validated rule as saved', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({
        success: true,
        data: validRule({ actions: { assignUserToGroups: { groupIds: ['00gFAKEGROUP2'] } } }),
      }),
    });
    const { updateGroupRule } = createRuleWriteOperations(core);
    const body = updateBody();

    const result = await updateGroupRule('0prFAKERULE', body);

    expect(core.makeApiRequest).toHaveBeenCalledWith('/api/v1/groups/rules/0prFAKERULE', {
      method: 'PUT',
      body,
      reason: 'Save group rule target groups',
    });
    expect(result.kind).toBe('saved');
    expect(result.kind === 'saved' && result.rule.actions?.assignUserToGroups?.groupIds).toEqual([
      '00gFAKEGROUP2',
    ]);
  });

  it("reports Okta's refusal as failed, with its reason", async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false, error: 'Rule is ACTIVE' }),
    });
    const { updateGroupRule } = createRuleWriteOperations(core);

    expect(await updateGroupRule('0prFAKERULE', updateBody())).toEqual({
      kind: 'failed',
      error: 'Rule is ACTIVE',
    });
  });

  /*
    A write is never retried on a dropped port, so a throw means the PUT may
    already have landed. Reporting it as failed would tell the admin nothing
    changed when it may have.
  */
  it('reports a throw as unknown, never failed', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockRejectedValue(new Error('message port closed')),
    });
    const { updateGroupRule } = createRuleWriteOperations(core);

    const result = await updateGroupRule('0prFAKERULE', updateBody());

    expect(result.kind).toBe('unknown');
  });

  it('reports an accepted write with an unreadable body as unknown', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: { id: 'x' } }),
    });
    const { updateGroupRule } = createRuleWriteOperations(core);

    const result = await updateGroupRule('0prFAKERULE', updateBody());

    expect(result.kind).toBe('unknown');
  });
});

describe('deleteGroupRule', () => {
  it('DELETEs the rule and reports it done', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true }),
    });
    const { deleteGroupRule } = createRuleWriteOperations(core);

    const result = await deleteGroupRule('0prFAKERULE');

    expect(core.makeApiRequest).toHaveBeenCalledWith('/api/v1/groups/rules/0prFAKERULE', {
      method: 'DELETE',
      reason: 'Delete group rule',
    });
    expect(result).toEqual({ kind: 'done' });
  });

  it('surfaces the error on failure', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false, error: 'rule is ACTIVE' }),
    });
    const { deleteGroupRule } = createRuleWriteOperations(core);

    expect(await deleteGroupRule('0prFAKERULE')).toEqual({
      kind: 'failed',
      error: 'rule is ACTIVE',
    });
  });
});

describe('activateGroupRule', () => {
  it('POSTs to the activate lifecycle endpoint and reports it done', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true }),
    });
    const { activateGroupRule } = createRuleWriteOperations(core);

    const result = await activateGroupRule('0prFAKERULE');

    expect(core.makeApiRequest).toHaveBeenCalledWith(
      '/api/v1/groups/rules/0prFAKERULE/lifecycle/activate',
      { method: 'POST', reason: 'Activate group rule' },
    );
    expect(result).toEqual({ kind: 'done' });
  });

  it('surfaces the error on failure', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false, error: 'boom' }),
    });
    const { activateGroupRule } = createRuleWriteOperations(core);

    expect(await activateGroupRule('0prFAKERULE')).toEqual({ kind: 'failed', error: 'boom' });
  });
});

describe('deactivateGroupRule', () => {
  it('POSTs to the deactivate lifecycle endpoint and reports it done', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true }),
    });
    const { deactivateGroupRule } = createRuleWriteOperations(core);

    const result = await deactivateGroupRule('0prFAKERULE');

    expect(core.makeApiRequest).toHaveBeenCalledWith(
      '/api/v1/groups/rules/0prFAKERULE/lifecycle/deactivate',
      { method: 'POST', reason: 'Deactivate group rule' },
    );
    expect(result).toEqual({ kind: 'done' });
  });

  it('surfaces the error on failure', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false, error: 'boom' }),
    });
    const { deactivateGroupRule } = createRuleWriteOperations(core);

    expect(await deactivateGroupRule('0prFAKERULE')).toEqual({ kind: 'failed', error: 'boom' });
  });
});

/*
  Rule-cache invalidation lives under the write itself rather than in the calling
  hooks, so a rule write cannot silently skip it (`D-089`, `D-095`).
*/
describe('rule-write cache invalidation', () => {
  /** A core whose single request resolves to `response`. */
  const coreReturning = (response: unknown) =>
    makeCore({ makeApiRequest: vi.fn().mockResolvedValue(response) });

  it('drops the org-wide snapshot when a rule is created', async () => {
    const ops = createRuleWriteOperations(coreReturning({ success: true, data: validRule() }));

    await ops.createGroupRule(createPayload());

    expect(noteRuleWrite).toHaveBeenCalledTimes(1);
  });

  it('leaves the snapshot alone when the create is rejected', async () => {
    const ops = createRuleWriteOperations(
      coreReturning({ success: false, error: 'Rule name already in use' }),
    );

    await ops.createGroupRule(createPayload());

    expect(noteRuleWrite).not.toHaveBeenCalled();
  });

  it('names the org and the tab the write went through', async () => {
    const ops = createRuleWriteOperations(
      coreReturning({ success: true }),
      'https://example.okta.com',
    );

    await ops.activateGroupRule('0prFAKERULE');

    expect(noteRuleWrite).toHaveBeenCalledWith({ origin: 'https://example.okta.com', tabId: 1 });
  });

  /*
    The rule exists in Okta even though the response was unreadable, so the
    snapshot is a rule short regardless of what this call returns.
  */
  it('drops the snapshot for a created rule whose response failed validation', async () => {
    const ops = createRuleWriteOperations(
      coreReturning({ success: true, data: { id: 'x', name: 'y' } }),
    );

    const result = await ops.createGroupRule(createPayload());

    expect(result.success).toBe(false);
    expect(noteRuleWrite).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['deleteGroupRule', (o: ReturnType<typeof createRuleWriteOperations>) => o.deleteGroupRule],
    ['activateGroupRule', (o: ReturnType<typeof createRuleWriteOperations>) => o.activateGroupRule],
    [
      'deactivateGroupRule',
      (o: ReturnType<typeof createRuleWriteOperations>) => o.deactivateGroupRule,
    ],
  ] as const)('drops the org-wide snapshot when %s succeeds', async (_name, pick) => {
    const ops = createRuleWriteOperations(coreReturning({ success: true }));

    await pick(ops)('0prFAKERULE');

    expect(noteRuleWrite).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['deleteGroupRule', (o: ReturnType<typeof createRuleWriteOperations>) => o.deleteGroupRule],
    ['activateGroupRule', (o: ReturnType<typeof createRuleWriteOperations>) => o.activateGroupRule],
    [
      'deactivateGroupRule',
      (o: ReturnType<typeof createRuleWriteOperations>) => o.deactivateGroupRule,
    ],
  ] as const)('leaves the snapshot alone when %s fails', async (_name, pick) => {
    const ops = createRuleWriteOperations(coreReturning({ success: false, error: 'boom' }));

    await pick(ops)('0prFAKERULE');

    expect(noteRuleWrite).not.toHaveBeenCalled();
  });

  it.each([
    ['deleteGroupRule', (o: ReturnType<typeof createRuleWriteOperations>) => o.deleteGroupRule],
    ['activateGroupRule', (o: ReturnType<typeof createRuleWriteOperations>) => o.activateGroupRule],
    [
      'deactivateGroupRule',
      (o: ReturnType<typeof createRuleWriteOperations>) => o.deactivateGroupRule,
    ],
  ] as const)('reports a throw from %s as unknown and drops the snapshot', async (_name, pick) => {
    const ops = createRuleWriteOperations(
      makeCore({ makeApiRequest: vi.fn().mockRejectedValue(new Error('message port closed')) }),
    );

    const result = await pick(ops)('0prFAKERULE');

    expect(result.kind).toBe('unknown');
    // It may have landed, so the snapshot is not trusted either.
    expect(noteRuleWrite).toHaveBeenCalledTimes(1);
  });

  it('drops the snapshot when an update is saved', async () => {
    const ops = createRuleWriteOperations(coreReturning({ success: true, data: validRule() }));

    await ops.updateGroupRule('0prFAKERULE', updateBody());

    expect(noteRuleWrite).toHaveBeenCalledTimes(1);
  });

  it('leaves the snapshot alone when an update is rejected', async () => {
    const ops = createRuleWriteOperations(coreReturning({ success: false, error: 'nope' }));

    await ops.updateGroupRule('0prFAKERULE', updateBody());

    expect(noteRuleWrite).not.toHaveBeenCalled();
  });

  it.each([
    ['a throw', () => vi.fn().mockRejectedValue(new Error('message port closed'))],
    ['an unreadable body', () => vi.fn().mockResolvedValue({ success: true, data: { id: 'x' } })],
  ])('drops the snapshot when an update is unknown after %s', async (_label, request) => {
    const ops = createRuleWriteOperations(makeCore({ makeApiRequest: request() }));

    const result = await ops.updateGroupRule('0prFAKERULE', updateBody());

    expect(result.kind).toBe('unknown');
    expect(noteRuleWrite).toHaveBeenCalledTimes(1);
  });

  it('never invalidates on a read', async () => {
    const ops = createRuleWriteOperations(coreReturning({ success: true, data: validRule() }));

    await ops.getRawGroupRule('0prFAKERULE');

    expect(noteRuleWrite).not.toHaveBeenCalled();
  });

  it('names the org and the tab the write went through', async () => {
    const ops = createRuleWriteOperations(
      coreReturning({ success: true }),
      'https://example.okta.com',
    );

    await ops.activateGroupRule('0prFAKERULE');

    expect(noteRuleWrite).toHaveBeenCalledWith({ origin: 'https://example.okta.com', tabId: 1 });
  });

  /*
    A stale snapshot expires on its own inside the TTL; a write reported as failed
    when Okta accepted it does not recover. So the cache is never allowed to
    decide the write's result.
  */
  it('still reports a successful write when invalidation itself fails', async () => {
    noteRuleWrite.mockRejectedValue(new Error('storage unavailable'));
    const ops = createRuleWriteOperations(coreReturning({ success: true }));

    await expect(ops.activateGroupRule('0prFAKERULE')).resolves.toEqual({ kind: 'done' });
  });
});

/**
 * An id is untrusted input (D-167): one holding `/` must stay a single encoded
 * segment, or it addresses a different endpoint than the operation names.
 */
describe('hostile ids reach the transport as one encoded segment (D-167)', () => {
  it('encodes the rule id on the read, the update and every lifecycle write', async () => {
    const hostile = 'x/lifecycle/deactivate';
    const core = makeCore();
    const ops = createRuleWriteOperations(core);

    await ops.getRawGroupRule(hostile);
    await ops.updateGroupRule(hostile, {} as UpdateRulePayload);
    await ops.deleteGroupRule(hostile);
    await ops.activateGroupRule(hostile);
    await ops.deactivateGroupRule(hostile);

    const makeApiRequest = vi.mocked(core.makeApiRequest);
    expect(makeApiRequest.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      '/api/v1/groups/rules/x%2Flifecycle%2Fdeactivate',
      '/api/v1/groups/rules/x%2Flifecycle%2Fdeactivate',
      '/api/v1/groups/rules/x%2Flifecycle%2Fdeactivate',
      '/api/v1/groups/rules/x%2Flifecycle%2Fdeactivate/lifecycle/activate',
      '/api/v1/groups/rules/x%2Flifecycle%2Fdeactivate/lifecycle/deactivate',
    ]);
  });
});
