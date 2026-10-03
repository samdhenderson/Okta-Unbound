/**
 * Tests for the group-cleanup operations' member fetch: malformed member rows are
 * dropped leniently by `parseOktaList`, so they can never reach the removal loop
 * (where their missing profile fields would crash the undo/audit bookkeeping).
 */
import { describe, it, expect, vi } from 'vitest';
import { createGroupCleanupOperations } from './groupCleanup';
import type { CoreApi } from './core';
import type { RequestResult } from '@/shared/scheduler/types';
import { makeFakeCore } from '@/test/factories/coreApi';

vi.mock('../../../shared/undoManager', () => ({
  logBulkRemoveAction: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../../shared/storage/auditStore', () => ({
  auditStore: { logOperation: vi.fn().mockResolvedValue(undefined) },
}));

/**
 * Build a fake CoreApi whose runOperation actually drives the per-item task.
 *
 * Keeps its own executor rather than `sequentialRunOperation`: this suite's
 * assertions read `status`/`item` without `index` or `value`, so the shared
 * richer shape is not interchangeable here.
 */
const makeCore = (overrides: Partial<CoreApi> = {}): CoreApi =>
  makeFakeCore({
    runOperation: vi.fn(
      async (
        _name,
        items: unknown[],
        task: (item: unknown, index: number, planId?: string) => unknown,
        options?: { plan?: unknown },
      ) => {
        // Mirrors the real runOperation: a planId reaches the task only when the
        // caller declared a plan, so a task that threads it through is testable.
        const planId = options?.plan ? 'fake-plan' : undefined;
        const results: Array<{ status: string; item: unknown; error?: unknown }> = [];
        let completed = 0;
        let failed = 0;
        for (let i = 0; i < items.length; i++) {
          try {
            await task(items[i], i, planId);
            results.push({ status: 'fulfilled', item: items[i] });
            completed++;
          } catch (error) {
            results.push({ status: 'rejected', item: items[i], error });
            failed++;
          }
        }
        return { results, completed, failed, cancelled: false, stoppedByError: false };
      },
    ),
    ...overrides,
  });

/** A schema-valid deprovisioned member row. */
const deprovisionedMember = {
  id: '00uFAKE1',
  status: 'DEPROVISIONED',
  profile: {
    login: 'gone@example.com',
    email: 'gone@example.com',
    firstName: 'Gone',
    lastName: 'Fake',
  },
};

describe('removeDeprovisioned boundary validation', () => {
  it('drops malformed member rows leniently so only validated members are removed', async () => {
    // DEPROVISIONED but missing the required `profile` — if this row survived
    // validation it would be selected for removal and crash the bookkeeping.
    const malformedDeprovisioned = { id: '00uFAKE2', status: 'DEPROVISIONED' };
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint === '/api/v1/groups/00gFAKE1') {
        return { success: true, data: { type: 'OKTA_GROUP', profile: { name: 'Fake Group' } } };
      }
      if (endpoint.startsWith('/api/v1/groups/00gFAKE1/users')) {
        return {
          success: true,
          data: [deprovisionedMember, malformedDeprovisioned],
          headers: {},
        };
      }
      throw new Error(`Unrouted test endpoint: ${endpoint}`);
    });
    const core = makeCore({ makeApiRequest });
    const removeUserFromGroup = vi.fn().mockResolvedValue({ success: true });
    const { removeDeprovisioned } = createGroupCleanupOperations(core, removeUserFromGroup);

    await removeDeprovisioned('00gFAKE1');

    // Only the validated deprovisioned member reached the removal loop.
    expect(removeUserFromGroup).toHaveBeenCalledTimes(1);
    expect(removeUserFromGroup).toHaveBeenCalledWith(
      '00gFAKE1',
      'Fake Group',
      expect.objectContaining({ id: '00uFAKE1' }),
      true,
      // The plan declared by `runOperation`, threaded down so the DELETEs are
      // attributed to the operation rather than running unaccounted for.
      'fake-plan',
    );
  });
});

/**
 * An id is untrusted input (D-167): one holding `/` must stay a single encoded
 * segment, or it addresses a different endpoint than the operation names.
 */
describe('hostile ids reach the transport as one encoded segment (D-167)', () => {
  it('encodes the group id on the type check and the member walk', async () => {
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint.includes('/users')) return { success: true, data: [], headers: {} };
      return { success: true, data: { type: 'OKTA_GROUP', profile: { name: 'G' } } };
    });
    const core = makeCore({ makeApiRequest });
    const { removeDeprovisioned } = createGroupCleanupOperations(core, vi.fn());

    await removeDeprovisioned('x/lifecycle/deactivate');

    expect(makeApiRequest.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      '/api/v1/groups/x%2Flifecycle%2Fdeactivate',
      '/api/v1/groups/x%2Flifecycle%2Fdeactivate/users?limit=200',
    ]);
  });
});
