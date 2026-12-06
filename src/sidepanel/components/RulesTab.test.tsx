/**
 * CHARACTERIZATION TESTS for RulesTab: the load/cache path, the activate and
 * deactivate flows and their gates, preview, and the search/filter/empty states.
 *
 * `RuleCard` and `RuleImpactModal` are stubbed so assertions target RulesTab's
 * orchestration; the rule detail rung is not stubbed, because which tier a verb
 * sits in — and what it takes to fire it — is part of that orchestration.
 *
 * Message passing is chrome-based (not fetch), so MSW does not apply: the chrome
 * messaging surface and the storage-backed modules are mocked instead.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RulesTab from './RulesTab';
import { ProgressProvider } from '../contexts/ProgressContext';
import { withAddressBar } from '../../test/harness/addressBar';
import type { FormattedRule } from '../../shared/types';
import type { RuleDestination } from '../contexts/NavigationContext';

// Child test doubles — observe the handler contracts RulesTab brokers.
const captured = vi.hoisted(() => ({ impact: {} as Record<string, unknown> }));

// The card brokers only `onOpenRule`; the write verbs belong to the rung's
// `ActionBar`, which this suite drives for real.
vi.mock('./RuleCard', () => ({
  default: (props: {
    rule: FormattedRule;
    onOpenRule?: (rule: FormattedRule) => void;
    isHighlighted?: boolean;
  }) => (
    <div
      data-testid={`rule-${props.rule.id}`}
      data-highlighted={String(Boolean(props.isHighlighted))}
    >
      <span>{props.rule.name}</span>
      <button onClick={() => props.onOpenRule?.(props.rule)}>open {props.rule.id}</button>
    </div>
  ),
}));

vi.mock('./RuleImpactModal', () => ({
  default: (
    props: Record<string, unknown> & { isOpen: boolean; onConfirmDeactivate?: () => void },
  ) => {
    captured.impact = props;
    if (!props.isOpen) return null;
    return (
      <div data-testid="impact-modal" data-mode={String(props.mode)}>
        <span>{String(props.ruleName)}</span>
        <button onClick={() => props.onConfirmDeactivate?.()}>confirm-deactivate</button>
      </div>
    );
  },
}));

// The panel's one org-rules source. Real by default — the walk runs through the
// mocked scheduler below — and overridable per test to serve a payload as the
// org snapshot would, with no rules read.
const orgRulesServed = vi.hoisted(() => ({ read: null as unknown }));
vi.mock('../hooks/fetchGroupRulesRequest', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/fetchGroupRulesRequest')>();
  return {
    ...actual,
    loadOrgRules: vi.fn((...args: Parameters<typeof actual.loadOrgRules>) =>
      orgRulesServed.read
        ? Promise.resolve(orgRulesServed.read as Awaited<ReturnType<typeof actual.loadOrgRules>>)
        : actual.loadOrgRules(...args),
    ),
  };
});

/** Have the org-rules source answer with `rules`, as a completed snapshot would. */
function serveOrgRules(rules: FormattedRule[]): void {
  orgRulesServed.read = {
    rules,
    rawRules: [],
    stats,
    conflicts: [],
    source: 'snapshot',
    obtainedAt: Date.now(),
  };
}

// Storage-backed modules — kept hermetic and controllable per test.

const loadTabState = vi.fn();
vi.mock('../../shared/tabState/tabStateManager', () => ({
  TabStateManager: {
    loadTabState: (...args: unknown[]) => loadTabState(...args),
    markTabVisited: vi.fn(),
    updateScrollPosition: vi.fn(),
  },
  saveRulesTabState: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../shared/undoManager', () => ({ logAction: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../shared/storage/auditStore', () => ({
  auditStore: { logOperation: vi.fn().mockResolvedValue(undefined) },
}));

// chrome mocks
const tabsSendMessage = vi.fn();
const runtimeSendMessage = vi.fn();

globalThis.chrome = {
  runtime: {
    sendMessage: runtimeSendMessage,
    getURL: (p: string) => p,
    onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  tabs: { sendMessage: tabsSendMessage },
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
} as any;

// fixtures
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

const stats = { total: 2, active: 1, inactive: 1, conflicts: 0 };

/**
 * A raw Okta group rule. `fetchGroupRulesRequest` runs in-panel and formats these,
 * so the suite mocks the raw `/api/v1/groups/rules` response and lets the real
 * helper produce the `FormattedRule` the stubbed `RuleCard` receives.
 */
function rawRule(over: Record<string, unknown> = {}) {
  return {
    id: 'r1',
    name: 'Engineering Rule',
    status: 'ACTIVE',
    conditions: { expression: { value: 'user.department=="Eng"' } },
    actions: { assignUserToGroups: { groupIds: ['g1'] } },
    created: '2020-01-01T00:00:00.000Z',
    lastUpdated: '2024-01-01T00:00:00.000Z',
    ...over,
  };
}

/** The two default raw fixtures: one ACTIVE, one INACTIVE, sharing a condition. */
const DEFAULT_RAW_RULES = [
  rawRule(),
  rawRule({ id: 'r2', name: 'Sales Rule', status: 'INACTIVE' }),
];

/** Scheduler GETs for the rules read (`/api/v1/groups/rules?limit=200`). */
const rulesFetchCalls = () =>
  runtimeSendMessage.mock.calls.filter((c) =>
    /^\/api\/v1\/groups\/rules/.test(String(c[0]?.endpoint)),
  );

function renderTab(props: Partial<React.ComponentProps<typeof RulesTab>> = {}) {
  return render(
    <ProgressProvider>
      <RulesTab targetTabId={1} {...props} />
    </ProgressProvider>,
  );
}

// The filter chips and the two analysis panels sit behind the rules strip's
// **More** tier and its `Filters` toggle; these helpers do the extra press.

/** Open the strip's **More** tier, if it is not already open. */
async function openMoreTier(): Promise<void> {
  const more = screen.queryByRole('button', { name: 'More' });
  if (more && more.getAttribute('aria-expanded') !== 'true') await userEvent.click(more);
}

/** Open one of the strip's analysis panels (Stats / This group). */
async function openPanel(label: RegExp): Promise<void> {
  await openMoreTier();
  await userEvent.click(screen.getByRole('button', { name: label }));
}

/** Disclose the filter panel that holds the chips and the sort selector. */
async function openFilters(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: /^Filters/ }));
}

/** Wait for the tab's own on-open fetch to land. */
async function rulesLoaded(): Promise<void> {
  await waitFor(() => expect(screen.queryByText('No Rules Loaded')).not.toBeInTheDocument());
}

/**
 * Load the rules and push one rule's detail rung, where every write verb lives.
 *
 * While the rung is up the list rung carries `hidden`, so a role query for **More**
 * resolves to the rung's strip unambiguously. `getByTestId` still reaches the
 * hidden cards, which the search/filter assertions rely on.
 */
async function openRuleRung(ruleId: string): Promise<void> {
  await rulesLoaded();
  await waitFor(() => expect(screen.getByTestId(`rule-${ruleId}`)).toBeInTheDocument());
  await userEvent.click(screen.getByRole('button', { name: `open ${ruleId}` }));
  await screen.findByTestId('rule-action-bar');
}

/**
 * Raw `/api/v1/groups/rules` response, reassignable per test (e.g. a failure).
 * Reset in `beforeEach` to the two default fixtures.
 */
let rulesFetchResponse: () => { success: boolean; data?: unknown[]; error?: string };

beforeEach(() => {
  vi.clearAllMocks();
  orgRulesServed.read = null;
  loadTabState.mockResolvedValue(null);
  rulesFetchResponse = () => ({ success: true, data: DEFAULT_RAW_RULES });

  // The rules read routes through the scheduler: raw rules from
  // /api/v1/groups/rules, then each target group's name from /api/v1/groups/{id}.
  // The impact capture, the /users/me lookup and the lifecycle mutations share
  // that path — all resolve success/empty so they settle.
  runtimeSendMessage.mockImplementation(async (msg: { action?: string; endpoint?: string }) => {
    if (msg.action !== 'scheduleApiRequest') return { success: false };
    if (/^\/api\/v1\/groups\/rules/.test(String(msg.endpoint))) return rulesFetchResponse();
    return { success: true, data: [], headers: {} };
  });

  // RulesTab makes no direct chrome.tabs.sendMessage reads; stub defensively.
  tabsSendMessage.mockResolvedValue({ success: true });
});

describe('RulesTab characterization', () => {
  /*
    Tabs stay mounted, so a fetch written as a plain mount effect would fire while
    the reader is on Groups and then fire nothing on the actual switch. Both
    halves are asserted: silence while hidden, and the fetch on arrival.
  */
  it('issues no request while the tab is hidden, and fetches on arrival', async () => {
    const { rerender } = render(
      <ProgressProvider>
        <RulesTab targetTabId={1} isActive={false} />
      </ProgressProvider>,
    );

    await waitFor(() => expect(loadTabState).toHaveBeenCalled());
    expect(rulesFetchCalls()).toHaveLength(0);

    rerender(
      <ProgressProvider>
        <RulesTab targetTabId={1} isActive />
      </ProgressProvider>,
    );

    await rulesLoaded();
    expect(rulesFetchCalls()).toHaveLength(1);
  });

  it('shows the empty state, with its own load prompt, when no Okta tab is connected', () => {
    renderTab({ targetTabId: undefined });
    expect(screen.getByText('No Rules Loaded')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Load Rules' }).length).toBeGreaterThan(0);
    expect(rulesFetchCalls()).toHaveLength(0);
  });

  it('loads rules via the content script and renders stats + cards', async () => {
    renderTab();
    await rulesLoaded();

    await waitFor(() => expect(screen.getByTestId('rule-r1')).toBeInTheDocument());
    expect(rulesFetchCalls()).toHaveLength(1);
    expect(runtimeSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'scheduleApiRequest',
        endpoint: '/api/v1/groups/rules?limit=200',
      }),
    );
    expect(screen.getByText('Engineering Rule')).toBeInTheDocument();
    expect(screen.getByText('Sales Rule')).toBeInTheDocument();

    // Stat tiles render their values, one press in: the grid is an analysis panel.
    await openPanel(/^Stats/);
    expect(
      within(screen.getByText('Total Rules').closest('div')!).getByText('2'),
    ).toBeInTheDocument();
    expect(within(screen.getByText('Active').closest('div')!).getByText('1')).toBeInTheDocument();
  });

  it('serves rules from the org snapshot without a content-script fetch', async () => {
    serveOrgRules([rule({ name: 'Cached Rule' })]);
    renderTab();
    await rulesLoaded();

    await waitFor(() => expect(screen.getByText('Cached Rule')).toBeInTheDocument());
    // A snapshot answer must not issue the scheduler rules read.
    expect(rulesFetchCalls()).toHaveLength(0);
  });

  /*
    Okta's rule engine only ever adds: activating writes memberships into
    every target group, and pausing the rule again removes none of them. With no
    symmetric undo the verb sits behind **More** with a confirm, and the endpoint
    fires only on confirm.
  */
  it('gates activation behind a confirm that states what cannot be undone', async () => {
    renderTab();
    await openRuleRung('r2');

    const activateEndpoint = '/api/v1/groups/rules/r2/lifecycle/activate';
    await openMoreTier();
    await userEvent.click(screen.getByRole('button', { name: 'Activate rule' }));

    // The dialog is up and nothing has been written yet.
    expect(await screen.findByRole('dialog')).toHaveTextContent(/only ever adds members/);
    expect(runtimeSendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: activateEndpoint }),
    );

    // The mutation routes through the scheduler: POST to the lifecycle endpoint.
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Activate' }),
    );
    await waitFor(() =>
      expect(runtimeSendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'scheduleApiRequest',
          endpoint: activateEndpoint,
          method: 'POST',
        }),
      ),
    );
  });

  /* The other half of the gate: dismissing it writes nothing. */
  it('writes nothing when the activation confirm is cancelled', async () => {
    renderTab();
    await openRuleRung('r2');

    await openMoreTier();
    await userEvent.click(screen.getByRole('button', { name: 'Activate rule' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(runtimeSendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: '/api/v1/groups/rules/r2/lifecycle/activate' }),
    );
  });

  /*
    Deactivation sits in the rung's **More** tier for the same reason as
    activation (Okta does not retract membership on deactivate). Its gate is `RuleImpactModal`, which names who is affected rather
    than describing it — so the verb needs no second dialog of its own.
  */
  it('gates deactivation behind the impact modal, committing only on confirm', async () => {
    renderTab();
    await openRuleRung('r1');

    // Clicking Deactivate opens the modal in 'deactivate' mode — no API call yet.
    await openMoreTier();
    await userEvent.click(screen.getByRole('button', { name: 'Deactivate rule' }));
    const modal = await screen.findByTestId('impact-modal');
    expect(modal).toHaveAttribute('data-mode', 'deactivate');
    const deactivateEndpoint = '/api/v1/groups/rules/r1/lifecycle/deactivate';
    expect(runtimeSendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: deactivateEndpoint }),
    );

    // Confirming commits the deactivation (POST via the scheduler).
    await userEvent.click(screen.getByRole('button', { name: 'confirm-deactivate' }));
    await waitFor(() =>
      expect(runtimeSendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'scheduleApiRequest',
          endpoint: deactivateEndpoint,
          method: 'POST',
        }),
      ),
    );
  });

  /*
   * Home's "View members a rule alone holds" row names *Preview impact* only for a
   * rule with target groups; this pins the condition it relies on.
   */
  it('offers Preview impact only on a rule with target groups', async () => {
    rulesFetchResponse = () => ({
      success: true,
      data: [rawRule({ id: 'r1', actions: { assignUserToGroups: { groupIds: [] } } })],
    });
    renderTab();
    await openRuleRung('r1');
    expect(screen.queryByRole('button', { name: 'Preview impact' })).not.toBeInTheDocument();
  });

  /*
   *Preview impact* writes nothing, so it stays in the row, as the rung's `primary`.
   */
  it('opens the impact modal in preview mode (read-only)', async () => {
    renderTab();
    await openRuleRung('r1');

    await userEvent.click(screen.getByRole('button', { name: 'Preview impact' }));
    const modal = await screen.findByTestId('impact-modal');
    expect(modal).toHaveAttribute('data-mode', 'preview');
    expect(runtimeSendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: '/api/v1/groups/rules/r1/lifecycle/deactivate' }),
    );
  });

  it('filters the list by search query', async () => {
    renderTab();
    await rulesLoaded();
    await waitFor(() => expect(screen.getByTestId('rule-r1')).toBeInTheDocument());

    await userEvent.type(screen.getByPlaceholderText(/Search rules/i), 'Sales');
    await waitFor(() => expect(screen.queryByTestId('rule-r1')).not.toBeInTheDocument());
    expect(screen.getByTestId('rule-r2')).toBeInTheDocument();
  });

  it('filters the list to active rules only', async () => {
    renderTab();
    await rulesLoaded();
    await waitFor(() => expect(screen.getByTestId('rule-r2')).toBeInTheDocument());

    await openFilters();
    await userEvent.click(screen.getByRole('button', { name: 'Active' }));
    expect(screen.getByTestId('rule-r1')).toBeInTheDocument();
    expect(screen.queryByTestId('rule-r2')).not.toBeInTheDocument();
  });

  it('keeps a broken rule reachable — it is neither active nor hidden', async () => {
    // An INVALID rule is one Okta can no longer evaluate. It is not active, so it
    // must be reachable through its own Status pill, Broken.
    rulesFetchResponse = () => ({
      success: true,
      data: [...DEFAULT_RAW_RULES, rawRule({ id: 'r3', name: 'Broken Rule', status: 'INVALID' })],
    });
    renderTab();
    await rulesLoaded();
    await waitFor(() => expect(screen.getByTestId('rule-r3')).toBeInTheDocument());

    await openFilters();
    await userEvent.click(screen.getByRole('button', { name: 'Active' }));
    expect(screen.queryByTestId('rule-r3')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Broken' }));
    expect(screen.getByTestId('rule-r3')).toBeInTheDocument();
    expect(screen.queryByTestId('rule-r1')).not.toBeInTheDocument();

    // Inactive and Broken are different facts, so neither pill admits the other's rule.
    await userEvent.click(screen.getByRole('button', { name: 'Inactive' }));
    expect(screen.getByTestId('rule-r2')).toBeInTheDocument();
    expect(screen.queryByTestId('rule-r3')).not.toBeInTheDocument();
  });

  it('surfaces a load failure in the error banner', async () => {
    // The rules read fails at the scheduler; the helper returns the error verbatim.
    rulesFetchResponse = () => ({ success: false, status: 503, error: 'Okta said no' });
    renderTab();
    // No `rulesLoaded()` wait: the on-open fetch is what fails here, so the
    // empty state stays put and the error banner is the thing to wait for.
    // Retargeted (Recovery PR): the banner states the reason code, never Okta's text.
    await waitFor(() => expect(screen.getByText('The rules did not load.')).toBeInTheDocument());
    expect(screen.getByText('Okta returned a server error (503).')).toBeInTheDocument();
    expect(screen.queryByText('Okta said no')).not.toBeInTheDocument();
    // And the rung is not a dead end — its own load prompt is still offered.
    expect(screen.getAllByRole('button', { name: 'Load Rules' }).length).toBeGreaterThan(0);
  });

  it('dismisses a load failure banner', async () => {
    rulesFetchResponse = () => ({ success: false, status: 503, error: 'SENTINEL-errorSummary' });
    renderTab();
    await waitFor(() => expect(screen.getByText('The rules did not load.')).toBeInTheDocument());
    expect(screen.queryByText(/SENTINEL/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));

    expect(screen.queryByText('The rules did not load.')).not.toBeInTheDocument();
  });

  /*
    A deep link opens the target rule's rung. Its presence is asserted through the
    strip, whose `aria-label` names the rule.
  */
  it('auto-loads rules when deep-linked to a rule with nothing loaded yet', async () => {
    // Arrive with a cross-tab deep-link (selectedRuleId) but no rules loaded and
    // no persisted state — the tab must fetch on its own, then open the target.
    renderTab({ selectedRuleId: 'r2' });

    await waitFor(() => expect(screen.getByTestId('rule-action-bar')).toBeInTheDocument());
    // Exactly one cache-first rules read: the tab's own on-open load serves the
    // deep link too, so nothing fires a second concurrent copy of it.
    expect(rulesFetchCalls()).toHaveLength(1);
    expect(screen.getByLabelText('Actions for Sales Rule')).toBeInTheDocument();
  });

  /* A persisted filter cannot swallow a deep link: the rung ignores the list's filter. */
  it('opens a deep-linked rule that the persisted filter would have hidden', async () => {
    loadTabState.mockResolvedValue({
      cachedRules: [rule(), rule({ id: 'r2', name: 'Sales Rule', status: 'INACTIVE' })],
      cachedStats: stats,
      lastFetchTime: new Date('2024-01-01').toISOString(),
      activeFilter: 'active',
    });

    renderTab({ selectedRuleId: 'r2' });

    // r2's rung opens despite the restored "active" filter...
    await waitFor(() =>
      expect(screen.getByLabelText('Actions for Sales Rule')).toBeInTheDocument(),
    );
    // ...and no network fetch was needed — the rules came from persisted state.
    expect(rulesFetchCalls()).toHaveLength(0);
  });

  /*
    **View duplicates** pushes the Duplicates rung, and *View* on a member pushes that
    rule's rung over it — so back returns to the sets, not to the list.
  */
  it('View duplicates pushes the Duplicates rung, and a member opens over it', async () => {
    // The two default fixtures share a condition and exclusions, so they form one set.
    // Under the panel's address bar, which is where the way back up now lives.
    render(
      <ProgressProvider>{withAddressBar('rules', <RulesTab targetTabId={1} />)}</ProgressProvider>,
    );
    await rulesLoaded();
    await waitFor(() => expect(screen.getByTestId('rule-r1')).toBeInTheDocument());
    expect(screen.queryByTestId('rule-action-bar')).not.toBeInTheDocument();

    await openMoreTier();
    await userEvent.click(screen.getByRole('button', { name: 'View duplicates' }));
    expect(await screen.findByRole('heading', { name: 'Duplicate rules' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'View Engineering Rule' }));
    expect(await screen.findByLabelText('Actions for Engineering Rule')).toBeInTheDocument();

    await userEvent.click(
      within(screen.getByRole('navigation', { name: 'Address' })).getByRole('button', {
        name: 'Duplicates',
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Duplicate rules' })).toBeInTheDocument();
    expect(screen.queryByTestId('rule-action-bar')).not.toBeInTheDocument();
  });
});

/**
 * The "Current group" pill: the relation is derived at filter time from each rule's
 * `groupIds`, never from the `affectsCurrentGroup` flag. That flag is not
 * trustworthy — the org-wide rules payload is formatted without a current group,
 * and persisted TabState freezes whatever flag was current.
 */
describe('RulesTab current-group filter', () => {
  it('scopes to the current group for rules served from the org-wide payload', async () => {
    // The payload is org-wide, so every rule it serves carries a falsy
    // affectsCurrentGroup — including r1, which does feed the current group g1.
    serveOrgRules([
      rule({
        id: 'r1',
        name: 'Feeds Current Group',
        groupIds: ['g1'],
        affectsCurrentGroup: false,
      }),
      rule({
        id: 'r2',
        name: 'Feeds Another Group',
        groupIds: ['g2'],
        affectsCurrentGroup: false,
      }),
    ]);

    renderTab({ currentGroupId: 'g1' });
    await rulesLoaded();
    await waitFor(() => expect(screen.getByTestId('rule-r1')).toBeInTheDocument());

    await openFilters();
    await userEvent.click(screen.getByRole('button', { name: 'Current group' }));

    expect(screen.getByTestId('rule-r1')).toBeInTheDocument();
    expect(screen.queryByTestId('rule-r2')).not.toBeInTheDocument();
  });

  it('excludes a rule that does not target the current group, even if flagged', async () => {
    // r2 carries a stale `affectsCurrentGroup: true`; membership is decided by
    // groupIds, not the flag.
    serveOrgRules([
      rule({ id: 'r1', name: 'Feeds Current Group', groupIds: ['g0', 'g1'] }),
      rule({
        id: 'r2',
        name: 'Stale Flag Rule',
        groupIds: ['g2'],
        affectsCurrentGroup: true,
      }),
    ]);

    renderTab({ currentGroupId: 'g1' });
    await rulesLoaded();
    await waitFor(() => expect(screen.getByTestId('rule-r2')).toBeInTheDocument());

    await openFilters();
    await userEvent.click(screen.getByRole('button', { name: 'Current group' }));

    expect(screen.getByTestId('rule-r1')).toBeInTheDocument();
    expect(screen.queryByTestId('rule-r2')).not.toBeInTheDocument();
  });

  it('yields an empty list when the restored filter has no current group', async () => {
    // A persisted 'current-group' filter can outlive the group that set it. The
    // chip is hidden without a currentGroupId, so the restored filter must match
    // nothing rather than throw or fall back to showing everything.
    loadTabState.mockResolvedValue({
      cachedRules: [
        rule({ id: 'r1', groupIds: ['g1'], affectsCurrentGroup: true }),
        rule({ id: 'r2', name: 'Sales Rule', groupIds: ['g2'] }),
      ],
      cachedStats: stats,
      lastFetchTime: new Date('2024-01-01').toISOString(),
      activeFilter: 'current-group',
    });

    renderTab();

    await waitFor(() => expect(screen.getByText('No Matching Rules')).toBeInTheDocument());
    expect(screen.queryByTestId('rule-r1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('rule-r2')).not.toBeInTheDocument();
    // No group detected → no chip to toggle it back off. Asserted with the filter
    // panel open, or the absence would hold vacuously.
    await openFilters();
    const show = screen.getByRole('group', { name: 'Show' });
    expect(within(show).getByRole('button', { name: 'All' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Current group' })).not.toBeInTheDocument();
  });
});

/**
 * Pins the rung stack's navigation contract — pop, the Duplicates rung staying
 * mounted under a pushed rule, the per-rule reset of the detail rung, the
 * condition's group-name lookup, and the impact modal's hand-off.
 */
describe('RulesTab rung navigation', () => {
  it('returns to the list, as it was left, when a rule rung is popped', async () => {
    render(
      <ProgressProvider>{withAddressBar('rules', <RulesTab targetTabId={1} />)}</ProgressProvider>,
    );
    await rulesLoaded();
    await userEvent.type(screen.getByPlaceholderText(/Search rules/i), 'Sales');
    await waitFor(() => expect(screen.queryByTestId('rule-r1')).not.toBeInTheDocument());
    await openRuleRung('r2');

    await userEvent.click(
      within(screen.getByRole('navigation', { name: 'Address' })).getByRole('button', {
        name: 'Rules',
      }),
    );

    await waitFor(() => expect(screen.queryByTestId('rule-action-bar')).not.toBeInTheDocument());
    expect(screen.getByPlaceholderText(/Search rules/i)).toHaveValue('Sales');
    expect(screen.getByTestId('rule-r2')).toBeVisible();
    expect(screen.queryByTestId('rule-r1')).not.toBeInTheDocument();
  });

  it('keeps the Duplicates rung choices across a member rule pushed over it', async () => {
    render(
      <ProgressProvider>{withAddressBar('rules', <RulesTab targetTabId={1} />)}</ProgressProvider>,
    );
    await rulesLoaded();
    await openMoreTier();
    await userEvent.click(screen.getByRole('button', { name: 'View duplicates' }));
    await screen.findByRole('heading', { name: 'Duplicate rules' });

    await userEvent.click(screen.getByRole('radio', { name: 'Keep Sales Rule' }));
    expect(screen.getByRole('radio', { name: 'Keep Sales Rule' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await userEvent.click(screen.getByRole('button', { name: 'View Engineering Rule' }));
    await screen.findByLabelText('Actions for Engineering Rule');
    await userEvent.click(
      within(screen.getByRole('navigation', { name: 'Address' })).getByRole('button', {
        name: 'Duplicates',
      }),
    );

    await screen.findByRole('heading', { name: 'Duplicate rules' });
    expect(screen.getByRole('radio', { name: 'Keep Sales Rule' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('opens the next rule with a clean draft and a collapsed tier', async () => {
    const { rerender } = renderTab();
    await openRuleRung('r1');

    await userEvent.click(screen.getByRole('button', { name: 'Edit groups' }));
    expect(screen.getByRole('button', { name: 'Done editing' })).toBeInTheDocument();
    await openMoreTier();
    expect(screen.getByRole('button', { name: 'More' })).toHaveAttribute('aria-expanded', 'true');

    // A deep link while a rung is up opens the requested rule in its place.
    rerender(
      <ProgressProvider>
        <RulesTab targetTabId={1} selectedRuleId="r2" />
      </ProgressProvider>,
    );

    await screen.findByLabelText('Actions for Sales Rule');
    expect(screen.queryByRole('button', { name: 'Done editing' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit groups' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('a cross-tab deep link resets the stack, so the rule it opens is one level deep', async () => {
    const tab = (props: Partial<React.ComponentProps<typeof RulesTab>> = {}) => (
      <ProgressProvider>
        {withAddressBar('rules', <RulesTab targetTabId={1} {...props} />)}
      </ProgressProvider>
    );
    const { rerender } = render(tab());
    await openRuleRung('r1');

    rerender(tab({ selectedRuleId: 'r2' }));

    await screen.findByLabelText('Actions for Sales Rule');
    const address = within(screen.getByRole('navigation', { name: 'Address' }));
    // The rung that was open is not left behind as a crumb: the trail is the
    // section, then the deep-linked rule.
    expect(address.queryByRole('button', { name: 'Engineering Rule' })).not.toBeInTheDocument();
    expect(address.getByRole('button', { name: 'Rules' })).toBeInTheDocument();
    expect(address.getByText('Sales Rule')).toHaveAttribute('aria-current', 'page');
  });

  it("looks up the groups an open rule's condition names, and only once it is open", async () => {
    const referenced = '00gFAKEFAKEFAKEFAKE1';
    serveOrgRules([
      rule({
        conditionExpression: `isMemberOfGroup("${referenced}")`,
        condition: `isMemberOfGroup("${referenced}")`,
      }),
    ]);
    const groupReads = () =>
      runtimeSendMessage.mock.calls.filter(
        (c) => String(c[0]?.endpoint) === `/api/v1/groups/${referenced}`,
      );

    renderTab();
    await waitFor(() => expect(screen.getByTestId('rule-r1')).toBeInTheDocument());
    expect(groupReads()).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'open r1' }));
    await screen.findByTestId('rule-action-bar');
    await waitFor(() => expect(groupReads().length).toBeGreaterThan(0));
  });

  it('closes the impact modal before following one of its groups to the Groups tab', async () => {
    const onNavigateToGroup = vi.fn();
    renderTab({ onNavigateToGroup });
    await openRuleRung('r1');

    await userEvent.click(screen.getByRole('button', { name: 'Preview impact' }));
    await screen.findByTestId('impact-modal');

    act(() => {
      (captured.impact.onNavigateToGroup as (groupId: string) => void)('g1');
    });

    expect(onNavigateToGroup).toHaveBeenCalledWith('g1');
    await waitFor(() => expect(screen.queryByTestId('impact-modal')).not.toBeInTheDocument());
  });
});

/*
  A deep link can name one of the rule page's own verbs (`RuleDestination`). The
  host here behaves as App does: `onRuleSelected` clears both the id and the
  destination, so the verb has to outlive the request to land.
*/
describe('RulesTab deep link destination', () => {
  interface Request {
    id: string;
    destination?: RuleDestination;
  }

  /** A fresh request object is a fresh link; the host clears it as App does. */
  function Host({ request }: { request: Request | null }) {
    const [held, setHeld] = React.useState<Request | null>(request);
    const [seen, setSeen] = React.useState<Request | null>(request);
    if (request !== seen) {
      setSeen(request);
      setHeld(request);
    }
    return (
      <ProgressProvider>
        <RulesTab
          targetTabId={1}
          selectedRuleId={held?.id ?? null}
          selectedRuleDestination={held?.destination}
          onRuleSelected={() => setHeld(null)}
        />
      </ProgressProvider>
    );
  }

  it('starts Preview impact on arrival, once, and again when the link is followed again', async () => {
    const { rerender } = render(<Host request={null} />);
    await rulesLoaded();

    rerender(<Host request={{ id: 'r1', destination: { open: { verb: 'preview-impact' } } }} />);

    const modal = await screen.findByTestId('impact-modal');
    expect(modal).toHaveAttribute('data-mode', 'preview');
    expect(within(modal).getByText('Engineering Rule')).toBeInTheDocument();

    act(() => (captured.impact.onClose as () => void)());
    await waitFor(() => expect(screen.queryByTestId('impact-modal')).not.toBeInTheDocument());
    // Spent: closing the preview does not bring it back.
    expect(screen.getByLabelText('Actions for Engineering Rule')).toBeInTheDocument();
    expect(screen.queryByTestId('impact-modal')).not.toBeInTheDocument();

    // The same link, followed to the rule already open, lands again.
    rerender(<Host request={{ id: 'r1', destination: { open: { verb: 'preview-impact' } } }} />);
    expect(await screen.findByTestId('impact-modal')).toHaveAttribute('data-mode', 'preview');
  });

  it('opens Edit groups on arrival', async () => {
    const { rerender } = render(<Host request={null} />);
    await rulesLoaded();

    rerender(<Host request={{ id: 'r2', destination: { open: { verb: 'edit-targets' } } }} />);

    await screen.findByLabelText('Actions for Sales Rule');
    expect(await screen.findByRole('button', { name: 'Done editing' })).toBeInTheDocument();
  });

  it('withholds Preview impact on a rule with no target groups, and just opens it', async () => {
    rulesFetchResponse = () => ({
      success: true,
      data: [
        rawRule({
          id: 'r3',
          name: 'Empty Rule',
          actions: { assignUserToGroups: { groupIds: [] } },
        }),
      ],
    });
    const { rerender } = render(<Host request={null} />);
    await rulesLoaded();
    await waitFor(() => expect(screen.getByTestId('rule-r3')).toBeInTheDocument());

    rerender(<Host request={{ id: 'r3', destination: { open: { verb: 'preview-impact' } } }} />);

    await screen.findByLabelText('Actions for Empty Rule');
    expect(screen.queryByTestId('impact-modal')).not.toBeInTheDocument();
  });
});
