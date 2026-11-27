/**
 * Tests for `useRulesData`: every load goes through the panel's one org-rules
 * source (`loadOrgRules`), a Refresh while the snapshot answers forces a snapshot
 * sync instead of a walk, and a snapshot that answers repaints the list with no
 * request while the tab is on screen.
 *
 * `loadOrgRules` and `useOrgSnapshot` are stubbed at their entry points; what
 * the source does underneath is pinned in `fetchGroupRulesRequest.orgRules.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useRulesData } from './useRulesData';
import { ProgressProvider } from '../contexts/ProgressContext';
import { formatRuleForDisplay } from '../../shared/ruleUtils';
import { loadOrgRules, type OrgRulesRead } from './fetchGroupRulesRequest';
import type { UseOrgSnapshotResult } from '../cache/useOrgSnapshot';
import type { FormattedRule, OktaGroupRule, RuleStats } from '../../shared/types';

vi.mock('./fetchGroupRulesRequest', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./fetchGroupRulesRequest')>()),
  loadOrgRules: vi.fn(),
}));

// D-106: no caught error or Okta-derived message may reach the logger.
const { logError } = vi.hoisted(() => ({ logError: vi.fn() }));
vi.mock('../../shared/utils/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: logError }),
}));

const snapshotState = vi.hoisted(() => ({
  current: null as unknown as UseOrgSnapshotResult<unknown>,
}));
vi.mock('../cache/useOrgSnapshot', () => ({
  useOrgSnapshot: () => snapshotState.current,
}));

const loadRulesFromSource = vi.mocked(loadOrgRules);

const ORIGIN = 'https://example.okta.com';
const WALKED_AT = Date.parse('2026-05-01T12:00:00.000Z');

/** The raw rule exactly as Okta returned it. */
const rawRule: OktaGroupRule = {
  id: '0prFAKE1',
  name: 'Rule One',
  status: 'ACTIVE',
  type: 'group_rule',
  created: '2020-01-01T00:00:00.000Z',
  lastUpdated: '2024-01-01T00:00:00.000Z',
  actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } },
};

/** A second raw rule that targets a DIFFERENT group. */
const otherRawRule: OktaGroupRule = {
  id: '0prFAKE2',
  name: 'Rule Two',
  status: 'INACTIVE',
  type: 'group_rule',
  created: '2021-01-01T00:00:00.000Z',
  lastUpdated: '2024-06-01T00:00:00.000Z',
  actions: { assignUserToGroups: { groupIds: ['00gFAKE2'] } },
};

/** The org-wide payload: formatted with no current group, as the source does. */
const orgRules: FormattedRule[] = [rawRule, otherRawRule].map((r) =>
  formatRuleForDisplay(r, undefined, []),
);
const orgStats: RuleStats = { total: 2, active: 1, inactive: 1, conflicts: 0 };

/** One answer from the org-rules source. */
function read(over: Partial<OrgRulesRead> = {}): OrgRulesRead {
  return {
    rules: orgRules,
    rawRules: [rawRule, otherRawRule],
    stats: orgStats,
    conflicts: [],
    source: 'snapshot',
    obtainedAt: WALKED_AT,
    ...over,
  };
}

/** The snapshot hook's state, defaulting to "has not finished a walk". */
function setSnapshot(over: Partial<UseOrgSnapshotResult<unknown>> = {}) {
  snapshotState.current = {
    rows: [],
    records: [],
    isReading: false,
    complete: false,
    lastFullWalkAt: null,
    isSyncing: false,
    error: null,
    failure: null,
    status: null,
    sync: vi.fn().mockResolvedValue(null),
    ...over,
  };
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <ProgressProvider>{children}</ProgressProvider>
);

beforeEach(() => {
  vi.clearAllMocks();
  setSnapshot();
  loadRulesFromSource.mockResolvedValue(read());
});

describe('useRulesData loads', () => {
  it('publishes one read of the org-rules source — rules and stats from the same answer', async () => {
    const { result } = renderHook(
      () => useRulesData({ targetTabId: 1, onError: vi.fn(), oktaOrigin: ORIGIN }),
      { wrapper },
    );

    await act(async () => {
      await result.current.loadRules();
    });

    expect(loadRulesFromSource).toHaveBeenCalledTimes(1);
    expect(loadRulesFromSource).toHaveBeenCalledWith(expect.any(Function), ORIGIN, {
      force: false,
    });
    expect(result.current.rules).toEqual(orgRules);
    expect(result.current.stats).toEqual(orgStats);
    expect(result.current.isLoading).toBe(false);
  });

  it('reports a zero API cost and the walk’s start as the last fetch time for a snapshot read', async () => {
    const { result } = renderHook(
      () => useRulesData({ targetTabId: 1, onError: vi.fn(), oktaOrigin: ORIGIN }),
      { wrapper },
    );

    await act(async () => {
      await result.current.loadRules();
    });

    expect(result.current.apiCost).toBe(0);
    expect(result.current.lastFetchTime).toBe(new Date(WALKED_AT).toISOString());
  });

  it('clears any previous error banner on a successful load', async () => {
    const onError = vi.fn();
    const { result } = renderHook(
      () => useRulesData({ targetTabId: 1, onError, oktaOrigin: ORIGIN }),
      { wrapper },
    );

    await act(async () => {
      await result.current.loadRules();
    });

    expect(onError).toHaveBeenCalledWith('');
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('serves the org-wide payload as given: no rule carries a group-scoped flag', async () => {
    // The tab derives "targets the current group" from `groupIds` itself; a flag
    // baked into a shared payload would be wrong for every other group.
    const { result } = renderHook(
      () => useRulesData({ targetTabId: 1, onError: vi.fn(), oktaOrigin: ORIGIN }),
      { wrapper },
    );

    await act(async () => {
      await result.current.loadRules();
    });

    const ruleOne = result.current.rules.find((r) => r.id === '0prFAKE1');
    expect(ruleOne?.groupIds).toContain('00gFAKE1');
    expect(result.current.rules.every((r) => !r.affectsCurrentGroup)).toBe(true);
  });

  it('counts one request for a walk this load started', async () => {
    loadRulesFromSource.mockImplementation(async () =>
      read({ source: 'walk', obtainedAt: Date.now() }),
    );
    const { result } = renderHook(
      () => useRulesData({ targetTabId: 1, onError: vi.fn(), oktaOrigin: ORIGIN }),
      { wrapper },
    );

    await act(async () => {
      await result.current.loadRules(true);
    });

    expect(loadRulesFromSource).toHaveBeenCalledWith(expect.any(Function), ORIGIN, {
      force: true,
    });
    expect(result.current.apiCost).toBe(1);
  });

  it('surfaces a failed read in the banner and keeps what was shown', async () => {
    loadRulesFromSource.mockRejectedValue(new Error('SENTINEL-errorSummary'));
    const onError = vi.fn();
    const { result } = renderHook(
      () => useRulesData({ targetTabId: 1, onError, oktaOrigin: ORIGIN }),
      { wrapper },
    );
    act(() => result.current.hydrate({ rules: orgRules, stats: orgStats }));

    await act(async () => {
      await result.current.loadRules();
    });

    // Deliberate behaviour change: the banner renders the reason code, and the
    // text channel never carries the thrown message.
    expect(onError).not.toHaveBeenCalledWith(expect.stringContaining('SENTINEL'));
    expect(result.current.loadFailure).toEqual({ code: 'unreported' });
    expect(result.current.rules).toEqual(orgRules);
    // Not known, never a made-up zero.
    expect(result.current.apiCost).toBeNull();
  });

  it('logs a fixed string on a failed read, never the caught message or error (D-106)', async () => {
    logError.mockClear();
    loadRulesFromSource.mockRejectedValue(new Error('Group "Secret Name" is invalid'));
    const { result } = renderHook(
      () => useRulesData({ targetTabId: 1, onError: vi.fn(), oktaOrigin: ORIGIN }),
      { wrapper },
    );

    await act(async () => {
      await result.current.loadRules();
    });

    expect(logError).toHaveBeenCalledWith('Rules load failed');
    for (const call of logError.mock.calls) {
      for (const arg of call) {
        expect(arg).not.toBeInstanceOf(Error);
        expect(String(arg)).not.toContain('Secret Name');
      }
    }
  });

  it('asks nothing without a connected tab', async () => {
    const onError = vi.fn();
    const { result } = renderHook(() => useRulesData({ onError, oktaOrigin: ORIGIN }), {
      wrapper,
    });

    await act(async () => {
      await result.current.loadRules();
    });

    expect(onError).toHaveBeenCalledWith('No Okta tab connected');
    expect(loadRulesFromSource).not.toHaveBeenCalled();
  });
});

describe('useRulesData when the snapshot answers', () => {
  it('repaints from the snapshot with no load call while the tab is on screen', async () => {
    setSnapshot({ complete: true, lastFullWalkAt: WALKED_AT, rows: [rawRule] });
    const { result } = renderHook(
      () => useRulesData({ targetTabId: 1, onError: vi.fn(), oktaOrigin: ORIGIN }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.rules).toEqual(orgRules));
    expect(loadRulesFromSource).toHaveBeenCalledWith(expect.any(Function), ORIGIN);
  });

  it('does not repaint while the tab is hidden', async () => {
    setSnapshot({ complete: true, lastFullWalkAt: WALKED_AT, rows: [rawRule] });
    renderHook(
      () => useRulesData({ targetTabId: 1, onError: vi.fn(), oktaOrigin: ORIGIN, isActive: false }),
      { wrapper },
    );

    await act(async () => {});
    expect(loadRulesFromSource).not.toHaveBeenCalled();
  });

  it('makes Refresh a forced snapshot sync, not a walk', async () => {
    const sync = vi.fn().mockResolvedValue(null);
    setSnapshot({ complete: true, lastFullWalkAt: WALKED_AT, rows: [rawRule], sync });
    const { result } = renderHook(
      () => useRulesData({ targetTabId: 1, onError: vi.fn(), oktaOrigin: ORIGIN }),
      { wrapper },
    );
    await waitFor(() => expect(loadRulesFromSource).toHaveBeenCalledTimes(1));

    await act(async () => {
      await result.current.loadRules(true);
    });

    expect(sync).toHaveBeenCalledWith(true);
    expect(loadRulesFromSource).toHaveBeenCalledTimes(1);
  });

  it('surfaces a failed Refresh sync in the banner', async () => {
    const sync = vi.fn().mockResolvedValue('SENTINEL-errorSummary');
    setSnapshot({ complete: true, lastFullWalkAt: WALKED_AT, rows: [rawRule], sync });
    const onError = vi.fn();
    const { result } = renderHook(
      () => useRulesData({ targetTabId: 1, onError, oktaOrigin: ORIGIN }),
      { wrapper },
    );

    await act(async () => {
      await result.current.loadRules(true);
    });

    // Deliberate behaviour change: the sync's message is not forwarded.
    expect(onError).not.toHaveBeenCalledWith(expect.stringContaining('SENTINEL'));
    expect(result.current.loadFailure).toEqual({ code: 'unreported' });
  });
});
