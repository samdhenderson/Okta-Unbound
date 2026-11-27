/**
 * @module sidepanel/hooks/useOktaApi/groupAnalysis.test
 * @description `compareGroups`: its member walks run as one `runOperation` batch,
 * a cached group costs nothing, each pair's overlap is counted, and a comparison
 * with an unread group throws rather than return understated figures.
 */
import { describe, it, expect, vi } from 'vitest';
import { createGroupAnalysisOperations } from './groupAnalysis';
import { makeFakeCore, sequentialRunOperation } from '../../../test/factories/coreApi';
import type { OktaUser } from '../../../shared/types';

const user = (id: string) =>
  ({ id, status: 'ACTIVE', profile: { login: `${id}@example.com` } }) as OktaUser;

const MEMBERS: Record<string, OktaUser[]> = {
  '00gFAKEa': [user('u1'), user('u2'), user('u3')],
  '00gFAKEb': [user('u2'), user('u3'), user('u4')],
  '00gFAKEc': [user('u3'), user('u5')],
};

const groups = [
  { id: '00gFAKEa', name: 'A' },
  { id: '00gFAKEb', name: 'B' },
  { id: '00gFAKEc', name: 'C' },
];

describe('compareGroups', () => {
  it('reads every uncached group through one runOperation batch', async () => {
    const runOperation = sequentialRunOperation();
    const getAllGroupMembers = vi.fn(
      async (id: string, _options?: { planId?: string }) => MEMBERS[id],
    );
    const { compareGroups } = createGroupAnalysisOperations(
      makeFakeCore({ runOperation }),
      getAllGroupMembers,
    );

    const result = await compareGroups(groups);

    expect(runOperation).toHaveBeenCalledTimes(1);
    expect(runOperation.mock.calls[0][1]).toEqual(groups);
    expect(getAllGroupMembers).toHaveBeenCalledTimes(3);
    expect(result.totalUniqueUsers).toBe(5);
    expect(result.intersection).toEqual(['u3']);
    expect(result.uniqueMembers['00gFAKEa']).toEqual(['u1']);
  });

  it('declares one plan for the batch and passes it to every member walk', async () => {
    const runOperation = sequentialRunOperation();
    const getAllGroupMembers = vi.fn(
      async (id: string, _options?: { planId?: string }) => MEMBERS[id],
    );
    const { compareGroups } = createGroupAnalysisOperations(
      makeFakeCore({ runOperation }),
      getAllGroupMembers,
    );

    await compareGroups(groups.slice(0, 2));

    // One plan for the comparison, so the walks do not open a plan each.
    expect(runOperation.mock.calls[0][3]).toMatchObject({ plan: { endpoint: '/api/v1/groups' } });
    for (const call of getAllGroupMembers.mock.calls) {
      expect(call[1]).toEqual({ planId: 'fake-plan' });
    }
  });

  it('counts each ordered pair, a zero included', async () => {
    const { compareGroups } = createGroupAnalysisOperations(
      makeFakeCore({ runOperation: sequentialRunOperation() }),
      async (id) => MEMBERS[id],
    );

    const { pairwiseOverlap } = await compareGroups(groups);

    expect(pairwiseOverlap?.['00gFAKEa']['00gFAKEb']).toBe(2);
    expect(pairwiseOverlap?.['00gFAKEb']['00gFAKEa']).toBe(2);
    expect(pairwiseOverlap?.['00gFAKEa']['00gFAKEc']).toBe(1);
    expect(pairwiseOverlap?.['00gFAKEa']['00gFAKEa']).toBeUndefined();
  });

  it('reads nothing for a cached group, and fills the cache with what it reads', async () => {
    const runOperation = sequentialRunOperation();
    const getAllGroupMembers = vi.fn(
      async (id: string, _options?: { planId?: string }) => MEMBERS[id],
    );
    const cache = new Map([['00gFAKEa', MEMBERS['00gFAKEa']]]);
    const { compareGroups } = createGroupAnalysisOperations(
      makeFakeCore({ runOperation }),
      getAllGroupMembers,
    );

    await compareGroups(groups.slice(0, 2), undefined, cache);

    expect(getAllGroupMembers).toHaveBeenCalledTimes(1);
    expect(getAllGroupMembers).toHaveBeenCalledWith('00gFAKEb', { planId: 'fake-plan' });
    expect(cache.has('00gFAKEb')).toBe(true);
  });

  it('throws when a group could not be read, rather than compare the rest', async () => {
    const { compareGroups } = createGroupAnalysisOperations(
      makeFakeCore({ runOperation: sequentialRunOperation() }),
      async (id) => {
        if (id === '00gFAKEb') throw new Error('fake 500');
        return MEMBERS[id];
      },
    );

    await expect(compareGroups(groups)).rejects.toThrow('Group comparison incomplete');
  });

  it('refuses fewer than two groups', async () => {
    const { compareGroups } = createGroupAnalysisOperations(
      makeFakeCore({ runOperation: sequentialRunOperation() }),
      async (id) => MEMBERS[id],
    );
    await expect(compareGroups(groups.slice(0, 1))).rejects.toThrow('Select 2-5 groups');
  });
});
