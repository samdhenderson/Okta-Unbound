/**
 * RulesTab's condition-builder rung: how it is reached, and that the draft typed into
 * it outlives the rung.
 *
 * The draft store lives in `RulesTab`, so popping the builder and opening it again
 * must hand back the admin's text; **Discard** on the rule rung must drop it. Okta is
 * mocked at the facades — the org-rules source and `useOktaApi` — and the builder
 * rung writes nothing, so no assertion here touches a request.
 */

import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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

// The facade. Nothing on these rungs is pressed that would issue a request, so every
// operation answers as an unconnected tab would.
vi.mock('../hooks/useOktaApi', () => {
  const ops = new Map<PropertyKey, ReturnType<typeof vi.fn>>();
  const api = new Proxy(
    {},
    {
      get: (_target, key) => {
        if (key === 'isLoading') return false;
        if (key === 'then') return undefined;
        if (!ops.has(key)) {
          ops.set(key, vi.fn().mockResolvedValue({ success: false, error: 'not connected' }));
        }
        return ops.get(key);
      },
    },
  );
  return { useOktaApi: () => api };
});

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

const CONDITION = 'user.department=="Eng"';

const engineering: FormattedRule = {
  id: 'r1',
  name: 'Engineering Rule',
  status: 'ACTIVE',
  condition: 'department == "Eng"',
  conditionExpression: CONDITION,
  groupIds: ['g1'],
  groupNames: ['Engineering'],
  userAttributes: ['department'],
  created: '2020-01-01T00:00:00.000Z',
  lastUpdated: '2024-01-01T00:00:00.000Z',
  affectsCurrentGroup: false,
  conflicts: [],
};

function renderTab() {
  return render(
    <ProgressProvider>{withAddressBar('rules', <RulesTab targetTabId={1} />)}</ProgressProvider>,
  );
}

/** The builder's editor — the one textbox on the rung. */
const editor = () => screen.getByRole('textbox', { name: 'Condition expression' });

/**
 * Wait for the builder rung to arrive. It is loaded on first use, so the first open
 * in a file pays a cold dynamic `import()` that outlasts Testing Library's 1s default.
 */
const builderReady = () =>
  screen.findByRole('textbox', { name: 'Condition expression' }, { timeout: 10_000 });

/** Go back one rung, from the builder to the rule, through the address bar. */
async function backToRule(): Promise<void> {
  await userEvent.click(
    within(screen.getByRole('navigation', { name: 'Address' })).getByRole('button', {
      name: 'Engineering Rule',
    }),
  );
}

// The builder rung is loaded on first use. Warm its module graph here, where a static
// import used to pay for it at collection, so no case's own budget carries the cold
// transform.
beforeAll(() => import('./rules/RuleBuilderRung'), 30_000);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadOrgRules).mockResolvedValue({
    rules: [engineering],
    rawRules: [],
    stats: { total: 1, active: 1, inactive: 0, conflicts: 0 },
    conflicts: [],
    source: 'snapshot',
    obtainedAt: Date.now(),
  } as Awaited<ReturnType<typeof loadOrgRules>>);
});

// A case drives the whole builder rung (parse, lint, preview) through user events, which
// runs past Vitest's 5s default on a loaded machine; the budget is for that, not a wait.
describe('RulesTab condition builder', { timeout: 20_000 }, () => {
  it('opens on the rule’s live condition from the rule rung', async () => {
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: 'open r1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Draft condition' }));
    await builderReady();

    expect(editor()).toHaveValue(CONDITION);
    expect(editor()).not.toHaveAttribute('aria-invalid');
  });

  it('moves focus into the builder when it arrives after the push that opened it', async () => {
    // The rung is loaded on first use, so the view stack's focus move finds nothing
    // to focus; the rung takes focus itself on arrival rather than leaving it on body.
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: 'open r1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Draft condition' }));
    await builderReady();

    const rung = editor().closest<HTMLElement>('[tabindex="-1"]');
    expect(rung).not.toBeNull();
    expect(rung).toContainElement(document.activeElement as HTMLElement);
  });

  it('keeps a typed draft across popping the builder, and resumes it', async () => {
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: 'open r1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Draft condition' }));
    await builderReady();
    await userEvent.type(editor(), ' AND user.title=="Lead"');

    await backToRule();

    // Back on the rule: the verb has become a notice that states the draft.
    expect(screen.queryByRole('textbox', { name: 'Condition expression' })).toBeNull();
    expect(screen.getByText(/Unsaved draft of this condition/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Draft condition' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(editor()).toHaveValue(`${CONDITION} AND user.title=="Lead"`);
  });

  it('drops the draft on Discard, so the builder reopens on the live condition', async () => {
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: 'open r1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Draft condition' }));
    await builderReady();
    await userEvent.type(editor(), ' AND');
    await backToRule();

    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));

    expect(screen.queryByText(/Unsaved draft/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Draft condition' }));
    expect(editor()).toHaveValue(CONDITION);
  });

  it('holds no draft once the text is edited back to the live condition', async () => {
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: 'open r1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Draft condition' }));
    await builderReady();
    await userEvent.type(editor(), 'x');
    await userEvent.type(editor(), '{Backspace}');
    await backToRule();

    expect(screen.queryByText(/Unsaved draft/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Draft condition' })).toBeInTheDocument();
  });

  it('states where unparseable text stops parsing', async () => {
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: 'open r1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Draft condition' }));
    await builderReady();
    await userEvent.type(editor(), ' &&');

    expect(editor()).toHaveAttribute('aria-invalid', 'true');
    expect(editor()).toHaveAccessibleDescription(
      `The expression ends early. An operator or separator has nothing after it. Line 1, character ${CONDITION.length + 4}.`,
    );
  });

  it('opens an empty builder for a new rule from the list strip', async () => {
    renderTab();
    await screen.findByRole('button', { name: 'open r1' });
    const more = screen.queryByRole('button', { name: 'More' });
    if (more) await userEvent.click(more);
    await userEvent.click(screen.getByRole('button', { name: 'New rule' }));
    await builderReady();

    expect(editor()).toHaveValue('');
    expect(screen.getByRole('heading', { level: 1, name: 'New rule' })).toBeInTheDocument();
  });
});
