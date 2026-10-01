/**
 * Tests for {@link useRuleConsolidation}, focused on audit attribution and write
 * ordering.
 *
 * A run records the signed-in admin as the audit entry's `performedBy`, from the
 * facade's `getCurrentUser()`. An actor the facade cannot resolve is recorded as
 * `performedBy: null` / `actorResolution: 'unavailable'` — never a placeholder
 * identity and never a reason to abort (`D-013`/`D-013b`) — and is surfaced as a
 * non-blocking `actorNotice` (`D-013c`).
 *
 * Rules-cache invalidation happens inside each write, below the mocked facade, so
 * it is pinned in `useOktaApi/ruleWrites.test.ts`. What stays here is the ordering
 * those assertions depend on: which writes this hook issues before it aborts.
 *
 * `useOktaApi`, the audit store and the undo manager are fully mocked.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useRuleConsolidation, type RetireRuleRef } from './useRuleConsolidation';
import { auditStore } from '../../shared/storage/auditStore';
import type { OktaGroupRule } from '../../shared/types';

vi.mock('../../shared/storage/auditStore', () => ({
  auditStore: { logOperation: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../../shared/undoManager', () => ({
  logAction: vi.fn().mockResolvedValue(undefined),
}));

const api = {
  getRawGroupRule: vi.fn(),
  createGroupRule: vi.fn(),
  deleteGroupRule: vi.fn(),
  activateGroupRule: vi.fn(),
  deactivateGroupRule: vi.fn(),
  getCurrentUser: vi.fn(),
  // A passthrough: runs each item's task in order, as the facade's scheduler path would.
  runOperation: vi.fn(
    async <T>(_name: string, items: T[], task: (item: T, index: number) => Promise<unknown>) => {
      for (const [index, item] of items.entries()) await task(item, index);
    },
  ),
};

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => api,
}));

const mockedAuditStore = vi.mocked(auditStore);

/** A minimal raw source rule the builder + retire loop can operate on. */
const rawRule: OktaGroupRule = {
  id: 'r1',
  name: 'Eng',
  type: 'group_rule',
  status: 'ACTIVE',
  conditions: { expression: { value: 'user.department=="Eng"' } },
  actions: { assignUserToGroups: { groupIds: ['g1'] } },
} as OktaGroupRule;

const cluster: RetireRuleRef[] = [{ id: 'r1', name: 'Eng', status: 'ACTIVE' }];

/** Drive openMerge → execute, returning the hook result for assertions. */
async function runMerge() {
  const { result } = renderHook(() =>
    useRuleConsolidation({
      targetTabId: 1,
      reload: vi.fn().mockResolvedValue(undefined),
      onError: vi.fn(),
    }),
  );

  act(() => {
    result.current.openMerge('r1', cluster);
  });
  await waitFor(() => expect(result.current.phase).toBe('preview'));

  await act(async () => {
    await result.current.execute();
  });
  await waitFor(() => expect(result.current.phase).toBe('done'));
  return result;
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getRawGroupRule.mockResolvedValue(rawRule);
  api.createGroupRule.mockResolvedValue({
    success: true,
    rule: { id: 'new', name: 'Eng (consolidated)' },
  });
  api.activateGroupRule.mockResolvedValue({ success: true });
  api.deactivateGroupRule.mockResolvedValue({ success: true });
  api.deleteGroupRule.mockResolvedValue({ success: true });
  api.getCurrentUser.mockResolvedValue({
    kind: 'resolved',
    email: 'admin@example.com',
    id: '00uFAKEADMIN',
  });
  mockedAuditStore.logOperation.mockResolvedValue(undefined);
});

describe('useRuleConsolidation audit attribution', () => {
  it('records the real signed-in admin as performedBy', async () => {
    await runMerge();

    expect(mockedAuditStore.logOperation).toHaveBeenCalledTimes(1);
    const entry = mockedAuditStore.logOperation.mock.calls[0][0];
    expect(entry.performedBy).toBe('admin@example.com');
    expect(entry.actorResolution).toBe('resolved');
    // One facade lookup per run, not a hand-rolled `/api/v1/users/me` request.
    expect(api.getCurrentUser).toHaveBeenCalledTimes(1);
  });

  it('records no actor, and still consolidates, when the lookup comes back unavailable', async () => {
    api.getCurrentUser.mockResolvedValue({ kind: 'unavailable', reason: 'threw' });

    const result = await runMerge();

    const entry = mockedAuditStore.logOperation.mock.calls[0][0];
    expect(entry.performedBy).toBeNull();
    expect(entry.actorResolution).toBe('unavailable');
    // The consolidation still completed: an unnamed actor is a labelled gap in the
    // trail, not a reason to refuse the operation (D-013).
    expect(result.current.phase).toBe('done');
  });
});

describe('useRuleConsolidation write ordering', () => {
  /*
    The create write drops the org-wide snapshot itself (D-089). This hook is
    responsible for issuing that write before anything that can abort the run, so
    these pin which writes each path reaches.
  */
  it('creates the replacement rule before any source is retired', async () => {
    await runMerge();

    expect(api.createGroupRule).toHaveBeenCalledTimes(1);
    expect(api.createGroupRule.mock.invocationCallOrder[0]).toBeLessThan(
      api.deleteGroupRule.mock.invocationCallOrder[0],
    );
  });

  it('has already created the rule when the run aborts at the activate step', async () => {
    // Activation fails, so no source is retired — but the created rule is real,
    // and the snapshot went with the create that made it.
    api.activateGroupRule.mockResolvedValue({ success: false, error: 'Activation failed' });

    const { result } = renderHook(() =>
      useRuleConsolidation({
        targetTabId: 1,
        reload: vi.fn().mockResolvedValue(undefined),
        onError: vi.fn(),
      }),
    );
    act(() => {
      result.current.openMerge('r1', cluster);
    });
    await waitFor(() => expect(result.current.phase).toBe('preview'));
    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.phase).toBe('error');
    expect(api.createGroupRule).toHaveBeenCalledTimes(1);
    expect(api.deleteGroupRule).not.toHaveBeenCalled();
  });

  it('writes nothing at all when the create is rejected', async () => {
    api.createGroupRule.mockResolvedValue({ success: false, error: 'Rule name already in use' });

    const { result } = renderHook(() =>
      useRuleConsolidation({
        targetTabId: 1,
        reload: vi.fn().mockResolvedValue(undefined),
        onError: vi.fn(),
      }),
    );
    act(() => {
      result.current.openMerge('r1', cluster);
    });
    await waitFor(() => expect(result.current.phase).toBe('preview'));
    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.phase).toBe('error');
    expect(api.activateGroupRule).not.toHaveBeenCalled();
    expect(api.deactivateGroupRule).not.toHaveBeenCalled();
    expect(api.deleteGroupRule).not.toHaveBeenCalled();
  });
});

describe('useRuleConsolidation actor-unavailable notice', () => {
  // D-013c: the admin is told, once and non-blockingly, that the run they just
  // performed was recorded without an actor.
  const NOTICE_TEXT =
    "Couldn't confirm your signed-in identity. This action will be recorded without an actor.";

  it('raises the notice and still consolidates when the actor is unavailable', async () => {
    api.getCurrentUser.mockResolvedValue({ kind: 'unavailable', reason: 'no-email' });

    const result = await runMerge();

    expect(result.current.actorNotice).toEqual({ text: NOTICE_TEXT, type: 'warning' });
    // Non-blocking: the replacement rule was created, activated and the source
    // retired, exactly as with a resolved actor.
    expect(api.createGroupRule).toHaveBeenCalledTimes(1);
    expect(api.deleteGroupRule).toHaveBeenCalledWith('r1');
    expect(result.current.phase).toBe('done');
    expect(result.current.result?.retired).toBe(1);
  });

  it('raises no notice when the actor resolved', async () => {
    const result = await runMerge();

    expect(result.current.actorNotice).toBeNull();
  });

  it('clears the notice when the wizard is closed', async () => {
    api.getCurrentUser.mockResolvedValue({ kind: 'unavailable', reason: 'failed' });

    const result = await runMerge();
    expect(result.current.actorNotice).not.toBeNull();

    act(() => {
      result.current.close();
    });
    expect(result.current.actorNotice).toBeNull();
  });
});

describe('useRuleConsolidation merge gate', () => {
  /*
    The cluster a merge is opened with was detected on the formatted list, which
    carries no `people.groups.include` and may be stale. The gate re-reads every
    member raw and refuses before any write unless all of them still share
    identical conditions.
  */
  const pair: RetireRuleRef[] = [
    { id: 'r1', name: 'Eng', status: 'ACTIVE' },
    { id: 'r2', name: 'Eng too', status: 'ACTIVE' },
  ];
  const second: OktaGroupRule = {
    ...rawRule,
    id: 'r2',
    name: 'Eng too',
    actions: { assignUserToGroups: { groupIds: ['g2'] } },
  };

  function openPair() {
    const hook = renderHook(() =>
      useRuleConsolidation({
        targetTabId: 1,
        reload: vi.fn().mockResolvedValue(undefined),
        onError: vi.fn(),
      }),
    );
    act(() => {
      hook.result.current.openMerge('r1', pair);
    });
    return hook.result;
  }

  it('previews the union of target groups from the fresh reads', async () => {
    api.getRawGroupRule.mockImplementation(async (id: string) => (id === 'r2' ? second : rawRule));

    const result = openPair();
    await waitFor(() => expect(result.current.phase).toBe('preview'));

    expect(api.runOperation).toHaveBeenCalledTimes(1);
    expect(api.getRawGroupRule).toHaveBeenCalledTimes(2);
    expect(result.current.preview?.resultingGroupIds).toEqual(['g1', 'g2']);
  });

  it('refuses, writing nothing, when a member now excludes someone the others do not', async () => {
    const excluding: OktaGroupRule = {
      ...second,
      conditions: { ...rawRule.conditions, people: { users: { exclude: ['00uFAKE1'] } } },
    };
    api.getRawGroupRule.mockImplementation(async (id: string) =>
      id === 'r2' ? excluding : rawRule,
    );

    const result = openPair();
    await waitFor(() => expect(result.current.phase).toBe('error'));

    expect(result.current.preview).toBeNull();
    expect(result.current.error).toMatch(/would change who is matched/);
    expect(api.createGroupRule).not.toHaveBeenCalled();
    expect(api.deleteGroupRule).not.toHaveBeenCalled();
  });

  it('refuses when a member includes a group the others do not', async () => {
    const including: OktaGroupRule = {
      ...second,
      conditions: { ...rawRule.conditions, people: { groups: { include: ['00gFAKE1'] } } },
    };
    api.getRawGroupRule.mockImplementation(async (id: string) =>
      id === 'r2' ? including : rawRule,
    );

    const result = openPair();
    await waitFor(() => expect(result.current.phase).toBe('error'));
    expect(api.createGroupRule).not.toHaveBeenCalled();
  });

  it('refuses, naming the count, when a member cannot be read', async () => {
    api.getRawGroupRule.mockImplementation(async (id: string) => (id === 'r2' ? null : rawRule));

    const result = openPair();
    await waitFor(() => expect(result.current.phase).toBe('error'));

    expect(result.current.error).toBe(
      'Could not load 1 of the 2 rules to merge, so nothing was changed.',
    );
    expect(api.createGroupRule).not.toHaveBeenCalled();
  });
});
