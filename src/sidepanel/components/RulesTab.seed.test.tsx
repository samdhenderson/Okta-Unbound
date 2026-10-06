/**
 * RulesTab's seeded builder: another tab asks for a new rule feeding a group (a
 * group's **Create feeding rule**, Home's **Build**), and the tab opens the builder on
 * a fresh new-rule draft holding exactly what the request established.
 *
 * Okta is mocked at the facades: the org-rules source, `useOktaApi` (whose roles read
 * answers "no roles", so the admin preflight clears), and the create executor the verb
 * host binds (`hooks/ruleEditRun`), whose own suite covers the create sequence.
 */

import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RulesTab from './RulesTab';
import { ProgressProvider } from '../contexts/ProgressContext';
import { withAddressBar } from '../../test/harness/addressBar';
import { loadOrgRules } from '../hooks/fetchGroupRulesRequest';
import { executeRuleCreate } from '../hooks/ruleEditRun';
import { resetEntityCache, setEntry } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import type { RuleBuilderSeed } from './rules/builder/ruleBuilderSeed';
import type { FormattedRule } from '../../shared/types';

const GROUP = '00gFAKE0000000000001';
const EXPRESSION = 'user.department=="Sales"';

vi.mock('./RuleCard', () => ({
  default: (props: { rule: FormattedRule }) => <span>rule {props.rule.id}</span>,
}));

// The facade. The admin preflight's roles read answers with no roles; everything else
// answers as an unconnected tab would.
vi.mock('../hooks/useOktaApi', () => {
  const ops = new Map<PropertyKey, ReturnType<typeof vi.fn>>();
  const api = new Proxy(
    {},
    {
      get: (_target, key) => {
        if (key === 'isLoading') return false;
        if (key === 'then') return undefined;
        if (!ops.has(key)) {
          ops.set(
            key,
            key === 'makeApiRequest'
              ? vi.fn().mockResolvedValue({ success: true, data: [] })
              : vi.fn().mockResolvedValue({ success: false, error: 'not connected' }),
          );
        }
        return ops.get(key);
      },
    },
  );
  return { useOktaApi: () => api };
});

vi.mock('../hooks/ruleEditRun', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/ruleEditRun')>()),
  executeRuleCreate: vi.fn(),
}));

vi.mock('../hooks/fetchGroupRulesRequest', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/fetchGroupRulesRequest')>();
  return {
    ...actual,
    loadOrgRules: vi.fn(),
    loadCachedGroupIndex: vi.fn().mockResolvedValue(null),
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

function renderTab(ruleSeed: RuleBuilderSeed | null, onRuleSeedOpened = vi.fn()) {
  const tab = (seed: RuleBuilderSeed | null) => (
    <ProgressProvider>
      {withAddressBar(
        'rules',
        <RulesTab targetTabId={1} ruleSeed={seed} onRuleSeedOpened={onRuleSeedOpened} />,
      )}
    </ProgressProvider>
  );
  const view = render(tab(ruleSeed));
  return { ...view, rerenderWith: (seed: RuleBuilderSeed | null) => view.rerender(tab(seed)) };
}

const editor = () => screen.getByRole('textbox', { name: 'Condition expression' });

/**
 * Wait for the builder rung to arrive. It is loaded on first use, so the first open
 * in a file pays a cold dynamic `import()` that outlasts Testing Library's 1s default.
 */
const builderReady = () =>
  screen.findByRole('textbox', { name: 'Condition expression' }, { timeout: 10_000 });
const nameField = () => screen.getByRole('textbox', { name: /^Name/ });
const strip = () => screen.getByTestId('rule-builder-action-bar');

// The builder rung is loaded on first use. Warm its module graph here, where a static
// import used to pay for it at collection, so no case's own budget carries the cold
// transform.
beforeAll(() => import('./rules/RuleBuilderRung'), 30_000);

beforeEach(() => {
  vi.clearAllMocks();
  resetEntityCache();
  // A name another surface already resolved: the chip reads it without a fetch.
  setEntry(cacheKeys.groupName(GROUP), 'Sales Team');
  vi.mocked(loadOrgRules).mockResolvedValue({
    rules: [],
    rawRules: [],
    stats: { total: 0, active: 0, inactive: 0, conflicts: 0 },
    conflicts: [],
    source: 'snapshot',
    obtainedAt: Date.now(),
  } as Awaited<ReturnType<typeof loadOrgRules>>);
  vi.mocked(executeRuleCreate).mockResolvedValue({
    kind: 'ran',
    steps: [{ step: 'create', status: 'done' }],
    created: 'created',
    rule: {
      id: '00rFAKE0000000000009',
      name: 'Sales intake',
      status: 'INACTIVE',
      type: 'group_rule',
      created: '2026-10-04T00:00:00.000Z',
      lastUpdated: '2026-10-04T00:00:00.000Z',
    },
    ruleStatus: 'inactive',
    actor: { kind: 'unavailable', reason: 'failed' },
  });
});

// A case drives the whole builder rung (parse, lint, preview) through user events, which
// runs past Vitest's 5s default on a loaded machine; the budget is for that, not a wait.
describe('RulesTab — a seeded new rule', { timeout: 20_000 }, () => {
  it('opens the builder with the seeded group as the one target, and the name and condition trimmed', async () => {
    const onRuleSeedOpened = vi.fn();
    renderTab(
      { groupId: GROUP, expression: `  ${EXPRESSION}  `, name: ' Sales intake ' },
      onRuleSeedOpened,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'New rule' })).toBeInTheDocument();
    await builderReady();
    expect(editor()).toHaveValue(EXPRESSION);
    expect(nameField()).toHaveValue('Sales intake');
    expect(await screen.findByRole('button', { name: 'Remove Sales Team' })).toBeInTheDocument();
    expect(screen.getByText('1 of 100 target groups')).toBeInTheDocument();
    expect(onRuleSeedOpened).toHaveBeenCalledTimes(1);
  });

  it('fills nothing the seed did not carry: a group alone leaves the name and condition empty', async () => {
    renderTab({ groupId: GROUP });
    await builderReady();

    expect(await screen.findByRole('button', { name: 'Remove Sales Team' })).toBeInTheDocument();
    expect(nameField()).toHaveValue('');
    expect(editor()).toHaveValue('');
    expect(within(strip()).queryByRole('button', { name: 'Create' })).toBeNull();
  });

  it('opens a request once, however often the parent re-renders it', async () => {
    const seed = { groupId: GROUP };
    const onRuleSeedOpened = vi.fn();
    const { rerenderWith } = renderTab(seed, onRuleSeedOpened);
    await builderReady();
    await screen.findByRole('button', { name: 'Remove Sales Team' });

    rerenderWith(seed);
    expect(onRuleSeedOpened).toHaveBeenCalledTimes(1);
    // One builder rung: a second push would leave the first as a crumb to go back to.
    const trail = within(screen.getByRole('navigation', { name: 'Address' }));
    expect(trail.queryByRole('button', { name: 'New rule' })).toBeNull();
  });

  it('creates the seeded rule through the confirm, targeting the seeded group', async () => {
    renderTab({ groupId: GROUP, expression: EXPRESSION, name: 'Sales intake' });
    await builderReady();
    await screen.findByRole('button', { name: 'Remove Sales Team' });

    await userEvent.click(within(strip()).getByRole('button', { name: 'Create' }));
    const confirm = await screen.findByRole('dialog');
    expect(within(confirm).getByText('Creates the rule Sales intake.')).toBeInTheDocument();
    expect(executeRuleCreate).not.toHaveBeenCalled();

    await userEvent.click(within(confirm).getByRole('button', { name: 'Create rule' }));

    expect(await screen.findByRole('heading', { name: 'What happened' })).toBeInTheDocument();
    expect(executeRuleCreate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'Sales intake', groupIds: [GROUP], expression: EXPRESSION }),
    );
  });
});
