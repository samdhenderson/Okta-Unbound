/**
 * Pins {@link useGroupRuleReferences}'s re-run function.
 *
 * The hook loads once per `(tab, group)` through `useOwedLoad`, which is what makes
 * leaving and returning to the rung free. `reload` is how the app-level refresh control
 * bypasses exactly that latch.
 *
 * `getOrgGroupRules` is mocked at the `useOktaApi` boundary: what is
 * pinned here is the hook's re-run contract, not the org-wide rules walk behind
 * it (which `groupDiscovery.test.ts` already covers).
 *
 * Fixtures use only fake placeholders (`00gFAKE…`, `0prFAKE…`) per CONTRIBUTING.md.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { OktaRequestError } from '../../shared/scheduler/requestResult';
import { useGroupRuleReferences } from './useGroupRuleReferences';
import type { FormattedRule } from '../../shared/types';

const getOrgGroupRules = vi.fn<() => Promise<FormattedRule[]>>();

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => ({ getOrgGroupRules }),
}));

const GROUP_ID = '00gFAKEGROUP1';
const TAB_ID = 1;

/** A rule whose condition consults {@link GROUP_ID} by id. */
function referencingRule(id: string, name: string): FormattedRule {
  return {
    id,
    name,
    status: 'ACTIVE',
    condition: `isMemberOfAnyGroup("${GROUP_ID}")`,
    conditionExpression: `isMemberOfAnyGroup("${GROUP_ID}")`,
    groupIds: [],
    userAttributes: [],
    created: '2026-01-01T00:00:00.000Z',
    lastUpdated: '2026-01-01T00:00:00.000Z',
  };
}

beforeEach(() => {
  getOrgGroupRules.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('useGroupRuleReferences', () => {
  it('resolves the rules that consult the group by id', async () => {
    getOrgGroupRules.mockResolvedValue([referencingRule('0prFAKERULE1', 'Contractors')]);

    const { result } = renderHook(() => useGroupRuleReferences(GROUP_ID, TAB_ID));

    await waitFor(() => expect(result.current.status).toBe('done'));
    expect(result.current.rules.map((rule) => rule.id)).toEqual(['0prFAKERULE1']);
  });

  describe('reload', () => {
    it('re-runs the resolution and republishes the new answer', async () => {
      getOrgGroupRules.mockResolvedValue([referencingRule('0prFAKERULE1', 'Contractors')]);

      const { result } = renderHook(() => useGroupRuleReferences(GROUP_ID, TAB_ID));
      await waitFor(() => expect(result.current.status).toBe('done'));
      expect(getOrgGroupRules).toHaveBeenCalledTimes(1);

      getOrgGroupRules.mockResolvedValue([
        referencingRule('0prFAKERULE1', 'Contractors'),
        referencingRule('0prFAKERULE2', 'Interns'),
      ]);
      act(() => result.current.reload());

      await waitFor(() => expect(result.current.rules).toHaveLength(2));
      expect(getOrgGroupRules).toHaveBeenCalledTimes(2);
      expect(result.current.status).toBe('done');
    });

    it('returns to the loading status while the re-read is in flight', async () => {
      getOrgGroupRules.mockResolvedValue([]);
      const { result } = renderHook(() => useGroupRuleReferences(GROUP_ID, TAB_ID));
      await waitFor(() => expect(result.current.status).toBe('done'));

      let release: () => void = () => {};
      getOrgGroupRules.mockReturnValue(
        new Promise((resolve) => {
          release = () => resolve([]);
        }),
      );
      act(() => result.current.reload());

      expect(result.current.status).toBe('loading');
      await act(async () => release());
      await waitFor(() => expect(result.current.status).toBe('done'));
    });

    it('clears a previous error rather than leaving it beside a fresh result', async () => {
      getOrgGroupRules.mockRejectedValueOnce(new OktaRequestError(429, 'Rate limited'));

      const { result } = renderHook(() => useGroupRuleReferences(GROUP_ID, TAB_ID));
      await waitFor(() => expect(result.current.status).toBe('error'));
      expect(result.current.failure).toEqual({ code: 'rate-limited' });

      getOrgGroupRules.mockResolvedValue([]);
      act(() => result.current.reload());

      await waitFor(() => expect(result.current.status).toBe('done'));
      expect(result.current.failure).toBeNull();
    });
  });
});
