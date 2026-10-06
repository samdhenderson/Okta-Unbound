/**
 * CHARACTERIZATION TESTS for RulesTab's re-read after a write it made.
 *
 * A target-group save on the rule rung and a settled merge on the Duplicates rung
 * both re-read the rules **unforced**: the write already invalidated the org-rules
 * source, and a forced read would turn a snapshot-backed list into a walk of the
 * whole org. The two rungs are stubbed down to the one callback each fires, so the
 * assertion lands on the read `RulesTab` issues in answer.
 *
 * Message passing is chrome-based (not fetch), so MSW does not apply: the chrome
 * messaging surface and the storage-backed modules are mocked instead.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RulesTab from './RulesTab';
import { ProgressProvider } from '../contexts/ProgressContext';
import { withAddressBar } from '../../test/harness/addressBar';
import { loadOrgRules } from '../hooks/fetchGroupRulesRequest';
import type { FormattedRule } from '../../shared/types';

vi.mock('./RuleCard', () => ({
  default: (props: { rule: FormattedRule; onOpenRule?: (rule: FormattedRule) => void }) => (
    <button onClick={() => props.onOpenRule?.(props.rule)}>open {props.rule.id}</button>
  ),
}));

vi.mock('./rules/RuleDetailView', () => ({
  default: (props: { onTargetsSaved?: () => void }) => (
    <button onClick={() => props.onTargetsSaved?.()}>save targets</button>
  ),
}));

vi.mock('./rules/RuleDuplicatesView', () => ({
  default: (props: { onSettled: () => void }) => (
    <button onClick={() => props.onSettled()}>settle merge</button>
  ),
}));

const stats = { total: 2, active: 1, inactive: 1, conflicts: 0 };

function rule(over: Partial<FormattedRule> = {}): FormattedRule {
  return {
    id: 'r1',
    name: 'Engineering Rule',
    status: 'ACTIVE',
    condition: 'department == "Eng"',
    conditionExpression: 'user.department=="Eng"',
    groupIds: ['g1'],
    groupNames: ['Engineering'],
    userAttributes: ['department'],
    created: '2020-01-01T00:00:00.000Z',
    lastUpdated: '2024-01-01T00:00:00.000Z',
    affectsCurrentGroup: false,
    conflicts: [],
    ...over,
  };
}

// The panel's one org-rules source, answered per test in `beforeEach`.
vi.mock('../hooks/fetchGroupRulesRequest', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/fetchGroupRulesRequest')>();
  return {
    ...actual,
    loadOrgRules: vi.fn(),
  };
});

vi.mock('../../shared/tabState/tabStateManager', () => ({
  TabStateManager: {
    loadTabState: vi.fn().mockResolvedValue(null),
    markTabVisited: vi.fn(),
    updateScrollPosition: vi.fn(),
  },
  saveRulesTabState: vi.fn().mockResolvedValue(undefined),
}));

globalThis.chrome = {
  runtime: {
    sendMessage: vi.fn().mockResolvedValue({ success: true, data: [], headers: {} }),
    getURL: (p: string) => p,
    onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  tabs: { sendMessage: vi.fn().mockResolvedValue({ success: true }) },
  storage: {
    local: {
      get: vi.fn((_k: unknown, cb?: (r: unknown) => void) => {
        if (cb) cb({});
        return Promise.resolve({});
      }),
      set: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn(),
    },
  },
} as unknown as typeof chrome;

const loadOrgRulesMock = vi.mocked(loadOrgRules);

/** The `force` flag of every org-rules read so far, in order. */
const readForces = () =>
  loadOrgRulesMock.mock.calls.map((call) => (call[2] as { force?: boolean } | undefined)?.force);

function renderTab() {
  return render(
    <ProgressProvider>{withAddressBar('rules', <RulesTab targetTabId={1} />)}</ProgressProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  // The two rules share a condition, so they form one duplicate set and the strip
  // offers **View duplicates**.
  loadOrgRulesMock.mockResolvedValue({
    rules: [rule(), rule({ id: 'r2', name: 'Sales Rule', status: 'INACTIVE' })],
    rawRules: [],
    stats,
    conflicts: [],
    source: 'snapshot',
    obtainedAt: Date.now(),
  } as Awaited<ReturnType<typeof loadOrgRules>>);
});

describe('RulesTab re-read after a write', () => {
  it('re-reads unforced after the rule rung saves its target groups', async () => {
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: 'open r1' }));
    expect(readForces()).toEqual([false]);

    await userEvent.click(screen.getByRole('button', { name: 'save targets' }));

    await waitFor(() => expect(readForces()).toEqual([false, false]));
  });

  it('re-reads unforced after a merge on the Duplicates rung settles', async () => {
    renderTab();
    await screen.findByRole('button', { name: 'open r1' });
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await userEvent.click(screen.getByRole('button', { name: 'View duplicates' }));
    expect(readForces()).toEqual([false]);

    await userEvent.click(await screen.findByRole('button', { name: 'settle merge' }));

    await waitFor(() => expect(readForces()).toEqual([false, false]));
  });
});
