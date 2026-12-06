/**
 * Tests for the group-member operations' paginated member fetch: malformed rows
 * are dropped leniently by `parseOktaList`, never thrown on.
 */
import { describe, it, expect, vi } from 'vitest';
import { createGroupMemberOperations } from './groupMembers';
import { logAction } from '../../../shared/undoManager';
import type { CoreApi } from './core';
import type { RequestResult } from '@/shared/scheduler/types';
import type { OktaUser } from './types';
import {
  makeFakeCore,
  sequentialRunOperation,
  type FakeCoreOverrides,
} from '@/test/factories/coreApi';

// The write paths log an undo entry through IndexedDB, which is not the subject
// of any assertion here.
vi.mock('../../../shared/undoManager', () => ({ logAction: vi.fn().mockResolvedValue(undefined) }));

/** Build a fake CoreApi whose transport is fully mocked. */
// `FakeCoreOverrides`, not `Partial<CoreApi>`: the factory deliberately loosens
// the generic `runOperation` field so a fake executor can be passed at all.
const makeCore = (overrides: FakeCoreOverrides = {}): CoreApi => makeFakeCore(overrides);

/** A schema-valid group member row. */
const validMember = {
  id: '00uFAKE1',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Fake',
  },
};

describe('getAllGroupMembers boundary validation', () => {
  it('drops malformed member rows leniently instead of failing the fetch', async () => {
    // Missing the required `profile` — the lenient list parser drops it.
    const malformed = { id: '00uFAKE2', status: 'ACTIVE' };
    const makeApiRequest = vi.fn().mockResolvedValue({
      success: true,
      data: [validMember, malformed],
      headers: {},
    });
    const core = makeCore({ makeApiRequest });
    const { getAllGroupMembers } = createGroupMemberOperations(core);

    const members = await getAllGroupMembers('00gFAKE1');

    expect(makeApiRequest).toHaveBeenCalledWith(
      '/api/v1/groups/00gFAKE1/users?limit=200&expand=group-rules',
      { reason: 'Load all group members', planId: 'fake-plan' },
    );
    expect(members.map((m) => m.id)).toEqual(['00uFAKE1']);
  });
});

/**
 * The member listing asks Okta for its own per-member rule attribution via the
 * private `expand=group-rules` parameter — the same one the admin console uses.
 * It rides along on a request the app already makes, so it costs nothing; the
 * only subtlety is that Okta does NOT echo it into its `rel="next"` link, so it
 * has to be re-applied on every later page or attribution would be exact for the
 * first 200 members and inferred for everyone after them.
 */
describe('getAllGroupMembers rule attribution', () => {
  /** Wrap a path in an Okta-style `rel="next"` Link header. */
  function nextLink(path: string): string {
    return `<https://example.okta.com${path}>; rel="next"`;
  }

  it('requests expand=group-rules and preserves the embed on the row', async () => {
    const embedded = { 'group-rules': [{ id: '0prFAKE1', name: 'Eng feeder' }] };
    const makeApiRequest = vi.fn().mockResolvedValue({
      success: true,
      data: [{ ...validMember, _embedded: embedded }],
      headers: {},
    });
    const { getAllGroupMembers } = createGroupMemberOperations(makeCore({ makeApiRequest }));

    const members = await getAllGroupMembers('00gFAKE1');

    expect(makeApiRequest).toHaveBeenCalledWith(
      '/api/v1/groups/00gFAKE1/users?limit=200&expand=group-rules',
      { reason: 'Load all group members', planId: 'fake-plan' },
    );
    expect(members[0]).toMatchObject({ _embedded: embedded });
  });

  it('re-applies the dropped expand on every page after the first', async () => {
    const page1 = '/api/v1/groups/00gFAKE1/users?limit=200&expand=group-rules';
    // Exactly what Okta hands back: the private expand is gone.
    const droppedNext = '/api/v1/groups/00gFAKE1/users?limit=200&after=cursor2';
    const makeApiRequest = vi.fn(async (url: string): Promise<RequestResult> => {
      const headers: Record<string, string> = url === page1 ? { link: nextLink(droppedNext) } : {};
      const data = url === page1 ? [validMember] : [{ ...validMember, id: '00uFAKE2' }];
      return { success: true, data, headers };
    });
    const { getAllGroupMembers } = createGroupMemberOperations(makeCore({ makeApiRequest }));

    const members = await getAllGroupMembers('00gFAKE1');

    expect(makeApiRequest).toHaveBeenNthCalledWith(2, `${droppedNext}&expand=group-rules`, {
      reason: 'Load all group members',
      planId: 'fake-plan',
    });
    expect(members.map((m) => m.id)).toEqual(['00uFAKE1', '00uFAKE2']);
  });
});

/**
 * `onPage` streams the roster: after each page the caller sees every member read
 * so far, before the next page has been requested — what lets a list paint from
 * page one instead of waiting for the whole walk.
 */
describe('getAllGroupMembers onPage', () => {
  it('hands over the members read so far after each page, before the next request', async () => {
    const page1 = '/api/v1/groups/00gFAKE1/users?limit=200&expand=group-rules';
    const page2 = '/api/v1/groups/00gFAKE1/users?limit=200&after=cursor2&expand=group-rules';
    const seen: string[][] = [];
    const requestsAtEachPage: number[] = [];
    const makeApiRequest = vi.fn(async (url: string): Promise<RequestResult> => {
      const headers: Record<string, string> =
        url === page1 ? { link: `<https://example.okta.com${page2}>; rel="next"` } : {};
      const data = url === page1 ? [validMember] : [{ ...validMember, id: '00uFAKE2' }];
      return { success: true, data, headers };
    });
    const { getAllGroupMembers } = createGroupMemberOperations(makeCore({ makeApiRequest }));

    const members = await getAllGroupMembers('00gFAKE1', {
      onPage: (soFar) => {
        seen.push(soFar.map((m) => m.id));
        requestsAtEachPage.push(makeApiRequest.mock.calls.length);
      },
    });

    expect(seen).toEqual([['00uFAKE1'], ['00uFAKE1', '00uFAKE2']]);
    // Page one is handed over while only one request has been made.
    expect(requestsAtEachPage).toEqual([1, 2]);
    expect(members.map((m) => m.id)).toEqual(['00uFAKE1', '00uFAKE2']);
  });
});

/**
 * Every membership write reports its group id so the assembly point
 * (`useOktaApi`) can drop that group's cached member list — and, by the
 * `registerDerived` cascade, its derived member-source breakdown.
 */
describe('membership-change reporting', () => {
  const user: OktaUser = {
    id: '00uFAKE1',
    status: 'ACTIVE',
    profile: {
      login: 'ada@example.com',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Fake',
    },
  };

  it('reports the group after a successful add', async () => {
    const onMembershipChanged = vi.fn();
    const core = makeCore({ makeApiRequest: vi.fn().mockResolvedValue({ success: true }) });
    const { addUserToGroup } = createGroupMemberOperations(core, onMembershipChanged);

    await addUserToGroup('00gFAKE1', 'Sales', user);

    expect(onMembershipChanged).toHaveBeenCalledWith('00gFAKE1');
  });

  it('reports the group after a successful removal', async () => {
    const onMembershipChanged = vi.fn();
    const core = makeCore({ makeApiRequest: vi.fn().mockResolvedValue({ success: true }) });
    const { removeUserFromGroup } = createGroupMemberOperations(core, onMembershipChanged);

    await removeUserFromGroup('00gFAKE1', 'Sales', user);

    expect(onMembershipChanged).toHaveBeenCalledWith('00gFAKE1');
  });

  /**
   * `skipUndoLog` suppresses the per-user *audit* entry a bulk caller aggregates
   * at the end. It says nothing about whether membership moved, so the cache must
   * still be dropped — this is the path `groupCleanup` takes.
   */
  it('reports the group even when the undo entry is suppressed', async () => {
    const onMembershipChanged = vi.fn();
    const core = makeCore({ makeApiRequest: vi.fn().mockResolvedValue({ success: true }) });
    const { removeUserFromGroup } = createGroupMemberOperations(core, onMembershipChanged);

    await removeUserFromGroup('00gFAKE1', 'Sales', user, true);

    expect(onMembershipChanged).toHaveBeenCalledWith('00gFAKE1');
  });

  it('suppresses the add entry under skipUndoLog yet still reports the group', async () => {
    const onMembershipChanged = vi.fn();
    const core = makeCore({ makeApiRequest: vi.fn().mockResolvedValue({ success: true }) });
    const { addUserToGroup } = createGroupMemberOperations(core, onMembershipChanged);
    vi.mocked(logAction).mockClear();

    await addUserToGroup('00gFAKE1', 'Sales', user, true);
    expect(logAction).not.toHaveBeenCalled();
    expect(onMembershipChanged).toHaveBeenCalledWith('00gFAKE1');

    await addUserToGroup('00gFAKE1', 'Sales', user);
    expect(logAction).toHaveBeenCalledTimes(1);
  });

  it('reports nothing when the write failed', async () => {
    const onMembershipChanged = vi.fn();
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false, error: 'denied' }),
    });
    const { addUserToGroup, removeUserFromGroup } = createGroupMemberOperations(
      core,
      onMembershipChanged,
    );

    await addUserToGroup('00gFAKE1', 'Sales', user);
    await removeUserFromGroup('00gFAKE2', 'Eng', user);

    expect(onMembershipChanged).not.toHaveBeenCalled();
  });

  it('reports each group the multi-group removal actually cleared', async () => {
    const onMembershipChanged = vi.fn();
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true }),
      // The inert default would never invoke the per-group task, so the callback
      // could not fire and the test would pass for the wrong reason.
      runOperation: sequentialRunOperation(),
    });
    const { removeUserFromGroups } = createGroupMemberOperations(core, onMembershipChanged);

    await removeUserFromGroups('00uFAKE1', ['00gFAKE1', '00gFAKE2']);

    expect(onMembershipChanged.mock.calls.map(([id]) => id)).toEqual(['00gFAKE1', '00gFAKE2']);
  });

  it('is optional — the operations work without a listener', async () => {
    const core = makeCore({ makeApiRequest: vi.fn().mockResolvedValue({ success: true }) });
    const { addUserToGroup } = createGroupMemberOperations(core);

    await expect(addUserToGroup('00gFAKE1', 'Sales', user)).resolves.toMatchObject({
      success: true,
    });
  });
});

/**
 * The per-membership proof read: one documented call answering "which rules
 * manage *this* user's membership of *this* group".
 *
 * Three states, as in the embed reader. A `200` with an empty list is Okta
 * asserting a manual add; a failure, or a body that is not a rule list, is Okta
 * saying nothing. Letting the second become the first manufactures a fact.
 */
describe('getMembershipRuleProof', () => {
  const proofOf = (result: unknown, transport = vi.fn().mockResolvedValue(result)) => ({
    transport,
    proof: createGroupMemberOperations(makeCore({ makeApiRequest: transport }))
      .getMembershipRuleProof,
  });

  it('asks the documented per-membership endpoint, once, with no pagination', async () => {
    const { transport, proof } = proofOf({ success: true, data: [] });

    await proof('00gFAKE1', '00uFAKE1');

    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport).toHaveBeenCalledWith('/api/v1/groups/00gFAKE1/users/00uFAKE1/group-rules', {
      reason: 'Check group rule attribution for member',
    });
  });

  it('reports the rules Okta names', async () => {
    const { proof } = proofOf({
      success: true,
      data: [{ id: '0prFAKE1', name: 'Eng feeder' }],
    });

    await expect(proof('00gFAKE1', '00uFAKE1')).resolves.toEqual({
      state: 'rules',
      rules: [{ id: '0prFAKE1', name: 'Eng feeder' }],
    });
  });

  it('reports an empty list as an authoritative manual add, not as no answer', async () => {
    const { proof } = proofOf({ success: true, data: [] });

    await expect(proof('00gFAKE1', '00uFAKE1')).resolves.toEqual({ state: 'no-rules' });
  });

  it('unwraps the list when Okta nests it under the key it uses elsewhere', async () => {
    const { proof } = proofOf({
      success: true,
      data: { 'group-rules': [{ id: '0prFAKE1', name: 'Eng feeder' }] },
    });

    await expect(proof('00gFAKE1', '00uFAKE1')).resolves.toMatchObject({ state: 'rules' });
  });

  it('reports a failed request as unknown rather than as a manual add', async () => {
    const { proof } = proofOf({ success: false, status: 403, error: 'denied' });

    await expect(proof('00gFAKE1', '00uFAKE1')).resolves.toEqual({ state: 'unknown' });
  });

  it.each([
    ['a null body', null],
    ['a string body', 'nope'],
    ['an object that is not the rule list', { total: 2 }],
    ['a list of unusable entries', [null, { id: 42 }]],
  ])('degrades %s to unknown, never to "no rule"', async (_label, data) => {
    const { proof } = proofOf({ success: true, data });

    await expect(proof('00gFAKE1', '00uFAKE1')).resolves.toEqual({ state: 'unknown' });
  });
});

/**
 * The list form of the proof: rung 4 of the certainty ladder (`docs/claims.md`).
 * It is sized by the user's groups, so it runs as one tracked operation.
 */
describe('getMembershipRuleProofs', () => {
  const NAME = 'Ask Okta about memberships';
  const setup = (transport: FakeCoreOverrides['makeApiRequest'], runOperation: unknown) => {
    const core = makeCore({ makeApiRequest: transport, runOperation });
    return { core, proofs: createGroupMemberOperations(core).getMembershipRuleProofs };
  };

  it('runs the groups as one planned operation that reports its progress', async () => {
    const transport = vi.fn().mockResolvedValue({ success: true, data: [] });
    const runOperation = sequentialRunOperation();
    const { proofs } = setup(transport, runOperation);

    await proofs('00uFAKE1', ['00gFAKE1', '00gFAKE2']);

    expect(runOperation).toHaveBeenCalledTimes(1);
    const [name, items, , options] = runOperation.mock.calls[0] as unknown as [
      string,
      string[],
      unknown,
      { plan: unknown; message: (p: { completed: number; total: number }) => string },
    ];
    expect(name).toBe(NAME);
    expect(items).toEqual(['00gFAKE1', '00gFAKE2']);
    expect(options.plan).toEqual({ endpoint: '/api/v1/groups', method: 'GET' });
    expect(options.message({ completed: 1, total: 2 })).toBe('Asked Okta about 1/2 memberships');
    expect(transport.mock.calls).toEqual([
      [
        '/api/v1/groups/00gFAKE1/users/00uFAKE1/group-rules',
        { reason: NAME, priority: 'low', planId: 'fake-plan' },
      ],
      [
        '/api/v1/groups/00gFAKE2/users/00uFAKE1/group-rules',
        { reason: NAME, priority: 'low', planId: 'fake-plan' },
      ],
    ]);
  });

  it('issues no request of its own outside the operation', async () => {
    // This `runOperation` records the call and runs nothing.
    const transport = vi.fn().mockResolvedValue({ success: true, data: [] });
    const { core, proofs } = setup(transport, vi.fn().mockResolvedValue(undefined));

    const answers = await proofs('00uFAKE1', ['00gFAKE1', '00gFAKE2']);

    expect(core.runOperation).toHaveBeenCalledTimes(1);
    expect(transport).not.toHaveBeenCalled();
    expect(answers.size).toBe(0);
  });

  it('keeps the three states apart for each group', async () => {
    const transport = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: [{ id: '0prFAKE1', name: 'Eng feeder' }] })
      .mockResolvedValueOnce({ success: true, data: [] })
      .mockResolvedValueOnce({ success: false, status: 403, error: 'denied' })
      .mockRejectedValueOnce(new Error('port closed'));
    const { proofs } = setup(transport, sequentialRunOperation());

    const answers = await proofs('00uFAKE1', ['00gFAKE1', '00gFAKE2', '00gFAKE3', '00gFAKE4']);

    expect([...answers]).toEqual([
      ['00gFAKE1', { state: 'rules', rules: [{ id: '0prFAKE1', name: 'Eng feeder' }] }],
      ['00gFAKE2', { state: 'no-rules' }],
      // A refused read and a rejected one are no answer, never a manual add.
      ['00gFAKE3', { state: 'unknown' }],
      ['00gFAKE4', { state: 'unknown' }],
    ]);
  });

  it('has no entry for a group a cancelled run never reached', async () => {
    const transport = vi.fn().mockResolvedValue({ success: true, data: [] });
    // Stands in for a run cancelled after its first item.
    const cancelledAfterOne = vi.fn(
      async (_name: string, items: string[], task: (item: string, index: number) => unknown) => {
        await task(items[0], 0);
      },
    );
    const { proofs } = setup(transport, cancelledAfterOne);

    const answers = await proofs('00uFAKE1', ['00gFAKE1', '00gFAKE2']);

    expect([...answers]).toEqual([['00gFAKE1', { state: 'no-rules' }]]);
  });

  it('opens no operation for an empty list', async () => {
    const transport = vi.fn();
    const { core, proofs } = setup(transport, sequentialRunOperation());

    const answers = await proofs('00uFAKE1', []);

    expect(core.runOperation).not.toHaveBeenCalled();
    expect(answers.size).toBe(0);
  });

  it('sends a hostile id as one encoded segment', async () => {
    const hostile = 'x/lifecycle/deactivate';
    const transport = vi.fn().mockResolvedValue({ success: true, data: [] });
    const { proofs } = setup(transport, sequentialRunOperation());

    await proofs(hostile, [hostile]);

    const segment = 'x%2Flifecycle%2Fdeactivate';
    expect(transport.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      `/api/v1/groups/${segment}/users/${segment}/group-rules`,
    ]);
  });
});

/**
 * An id is untrusted input: one holding `/` must stay a single encoded
 * segment, or it addresses a different endpoint than the operation names.
 */
describe('hostile ids reach the transport as one encoded segment', () => {
  it('encodes both the group and the user id on every membership endpoint', async () => {
    const hostile = 'x/lifecycle/deactivate';
    const makeApiRequest = vi.fn().mockResolvedValue({ success: true, data: [], headers: {} });
    const core = makeCore({ makeApiRequest, runOperation: sequentialRunOperation() });
    const ops = createGroupMemberOperations(core);
    const user = { ...validMember, id: hostile } as OktaUser;

    await ops.removeUserFromGroup(hostile, 'Group', user, true);
    await ops.removeUserFromGroups(hostile, [hostile]);
    await ops.getAllGroupMembers(hostile);
    await ops.getMembershipRuleProof(hostile, hostile);
    await ops.addUserToGroup(hostile, 'Group', user);

    const segment = 'x%2Flifecycle%2Fdeactivate';
    expect(makeApiRequest.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      `/api/v1/groups/${segment}/users/${segment}`,
      `/api/v1/groups/${segment}/users/${segment}`,
      `/api/v1/groups/${segment}/users?limit=200&expand=group-rules`,
      `/api/v1/groups/${segment}/users/${segment}/group-rules`,
      `/api/v1/groups/${segment}/users/${segment}`,
    ]);
  });
});
