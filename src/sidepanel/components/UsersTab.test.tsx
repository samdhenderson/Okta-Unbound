/**
 * CHARACTERIZATION TESTS for UsersTab. Some assertions pin behavior that is
 * arguably a bug; change the behavior in its own commit and flip the assertion
 * there rather than "fixing" a test here.
 *
 * Harness: UsersTab makes no direct `chrome.tabs.sendMessage` reads — every
 * read and write goes through the real `useOktaApi` →
 * `chrome.runtime.sendMessage({ action: 'scheduleApiRequest', endpoint })`, so
 * only the runtime surface is mocked and scheduler traffic is observable.
 *
 * Timer discipline: fake ONLY `setTimeout`/`clearTimeout` — vitest's default set
 * also stubs queueMicrotask/nextTick, which deadlocks Testing Library's async
 * wrapper. Debounce tests drive the input with synchronous `fireEvent`;
 * async-only tests use real timers + `findBy`.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, within } from '@testing-library/react';
import UsersTab from './UsersTab';
import { withAddressBar } from '../../test/harness/addressBar';

const userContext = vi.hoisted(() => ({
  current: { userInfo: null, isLoading: false, oktaOrigin: null } as {
    userInfo: { userId: string; userName: string; userStatus?: string } | null;
    isLoading: boolean;
    oktaOrigin: string | null;
  },
}));

vi.mock('../hooks/useUserContext', () => ({
  useUserContext: () => userContext.current,
}));

// addUserToGroup logs an undo action on success.
vi.mock('../../shared/undoManager', () => ({
  logAction: vi.fn(),
  logBulkRemoveAction: vi.fn(),
  logFailedMembershipRun: vi.fn(),
  logBulkAddAction: vi.fn(),
}));

const runtimeSendMessage = vi.fn();
const tabsSendMessage = vi.fn();

globalThis.chrome = {
  runtime: {
    sendMessage: runtimeSendMessage,
    getURL: (p: string) => p,
    onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  tabs: { sendMessage: tabsSendMessage },
  storage: { local: { get: vi.fn(), set: vi.fn(), remove: vi.fn() } },
} as any;

// The scheduler (runtime.sendMessage) endpoint router used by the real useOktaApi.
type Route = [RegExp, (msg: any) => any];
let routes: Route[] = [];
function route(pattern: RegExp, respond: (msg: any) => any) {
  routes.push([pattern, respond]);
}

function tabCalls(action?: string) {
  return tabsSendMessage.mock.calls
    .map((c) => c[1])
    .filter((m) => (action ? m.action === action : true));
}

function schedulerEndpoints() {
  return runtimeSendMessage.mock.calls.map((c) => c[0].endpoint).filter(Boolean);
}

/** Scheduler GETs for a single user's details, e.g. `/api/v1/users/u1`. */
function userDetailCalls() {
  return schedulerEndpoints().filter((e) => /^\/api\/v1\/users\/[^/?]+$/.test(e));
}

/**
 * Strategy-1 (`q=`) scheduler calls — one per committed user-search cycle. The
 * `search=`/`filter=` fallbacks only fire when `q=` returns nothing, so counting
 * `q=` calls is the debounce signal, independent of the fallback chain.
 */
function userSearchCalls() {
  return schedulerEndpoints().filter((e) => /^\/api\/v1\/users\?q=/.test(e));
}

/** Scheduler GETs for a user's group memberships, e.g. `/api/v1/users/u1/groups`. */
const USER_GROUPS = /^\/api\/v1\/users\/[^/?]+\/groups/;
function userGroupsCalls() {
  return schedulerEndpoints().filter((e) => USER_GROUPS.test(e));
}

/** The scheduler GET for the group-rules read (membership analysis on a cache miss). */
const GROUP_RULES = /^\/api\/v1\/groups\/rules/;

function oktaUser(over: Record<string, any> = {}) {
  const { profile, ...rest } = over;
  return {
    id: 'u1',
    status: 'ACTIVE',
    created: '2020-01-01T00:00:00.000Z',
    lastLogin: '2024-01-01T00:00:00.000Z',
    ...rest,
    profile: {
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@x.com',
      login: 'ada@x.com',
      department: 'Engineering',
      ...(profile ?? {}),
    },
  };
}

function rawGroup(over: Record<string, any> = {}) {
  return {
    id: 'g1',
    type: 'OKTA_GROUP',
    profile: { name: 'Engineering', description: 'Eng team' },
    ...over,
  };
}

/**
 * An ACTIVE rule feeding `g1`, in the raw shape the `/api/v1/groups/rules`
 * listing returns; the panel formats it in-panel.
 */
function activeRule(over: Record<string, any> = {}) {
  return {
    id: 'r1',
    name: 'Eng auto-assign',
    status: 'ACTIVE',
    type: 'group_rule',
    created: '2026-01-01T00:00:00.000Z',
    lastUpdated: '2026-01-01T00:00:00.000Z',
    conditions: { expression: { value: 'user.department == "Engineering"' } },
    actions: { assignUserToGroups: { groupIds: ['g1'] } },
    ...over,
  };
}

// timer helpers (mirrors GroupsTab.test.tsx)
function useDebounceTimers() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
}

function setValue(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
}

function typeInto(input: HTMLElement, text: string) {
  let acc = (input as HTMLInputElement).value;
  for (const ch of text) {
    acc += ch;
    fireEvent.change(input, { target: { value: acc } });
  }
}

async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

/** Flush pending microtasks (promise chains) with no timer advance. */
async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

/**
 * The Users tab's own search box. The comparison surface's search box carries
 * the same placeholder and stays mounted alongside it, so the query is scoped
 * to the subtree outside the comparison.
 */
const userSearchInput = () => {
  const outside = screen
    .getAllByPlaceholderText('Search users...')
    .filter((el) => !el.closest('[data-testid="user-comparison-view"]'));
  if (outside.length !== 1) {
    throw new Error(`expected exactly one Users tab search box, found ${outside.length}`);
  }
  return outside[0] as HTMLElement;
};
const groupSearchInput = () => screen.getByPlaceholderText('Type to search by group name...');

/**
 * One membership row, scoped by the group id the row carries. Scoping is
 * mandatory: the Groups pane header renders a filter pill per bucket (`Rule`,
 * `Direct`, `App`, `Unresolved`), so an unscoped query for a verdict matches the
 * pill instead of the row.
 *
 * Async on purpose — do not make this a bare `getByRole`. Waiting on the group
 * name alone resolves against the Profile pane's `department` span (same fixture
 * text) while the membership list is still loading; only the row's own heading is
 * the right wait. The generous timeout covers the three-request chain behind a
 * row: user search, `/users/{id}/groups`, then the rules read.
 */
/**
 * The search result row for Ada, as the thing a reader actually presses.
 *
 * The row's whole-card click target is a `StretchedButton` overlay rather than
 * `ListRow as="button"` — a row that holds a selection checkbox cannot also *be*
 * a button, which is axe's `nested-interactive`. The overlay carries the same
 * label on every row and names this one through its accessible description, so
 * the pair is the row's identity. Retargeting, not relaxing: the click that
 * follows still selects Ada and every assertion downstream is unchanged.
 */
const adaResultRow = () =>
  screen.findByRole(
    'button',
    { name: 'View user details', description: 'Ada Lovelace' },
    { timeout: 2000 },
  );

const MEMBERSHIP_ROW_TIMEOUT_MS = 5000;

async function membershipRow(groupName: string): Promise<HTMLElement> {
  const heading = await screen.findByRole(
    'heading',
    { level: 4, name: groupName },
    { timeout: MEMBERSHIP_ROW_TIMEOUT_MS },
  );
  const row = heading.closest('[data-group-id]');
  expect(row).not.toBeNull();
  return row as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  routes = [];
  userContext.current = { userInfo: null, isLoading: false, oktaOrigin: null };

  // sensible defaults; individual tests override.
  route(/^\/api\/v1\/users\?/, () => ({ success: true, data: [] }));
  route(USER_GROUPS, () => ({ success: true, data: [] }));
  // Raw empty rules by default (the helper formats them in-panel).
  route(GROUP_RULES, () => ({ success: true, data: [] }));
  // `GET /api/v1/users/{id}` gets no blanket default: the tests that load a user
  // route it explicitly, so the lifecycle tests' own route is never shadowed.

  // UsersTab makes no direct chrome.tabs.sendMessage calls; the stub only lets
  // `tabCalls('searchUsers')` assert that (always zero).
  tabsSendMessage.mockResolvedValue({ success: false, error: 'no direct tab calls' });

  runtimeSendMessage.mockImplementation(async (msg: any) => {
    if (msg.action !== 'scheduleApiRequest') return { success: false };
    // Last-registered route wins, so a test's post-load override (e.g. the
    // getUserById refresh) beats a default registered earlier (the getUserDetails
    // load) on the same endpoint.
    for (let i = routes.length - 1; i >= 0; i--) {
      const [pattern, respond] = routes[i];
      if (pattern.test(msg.endpoint)) return respond(msg);
    }
    return { success: false, error: `unrouted endpoint: ${msg.endpoint}` };
  });
});

afterEach(() => {
  vi.useRealTimers();
});

// 1. User-search debounce (600ms, min 2 chars) — bounded sendMessage traffic.
//    A handleSearch identity regression here fails silently (search stops).
describe('user search: 600ms debounce contract', () => {
  it('fires exactly one scheduler user search 600ms after the last keystroke', async () => {
    useDebounceTimers();
    render(<UsersTab targetTabId={1} />);
    runtimeSendMessage.mockClear();

    typeInto(userSearchInput(), 'ada');

    await advance(599);
    expect(userSearchCalls()).toHaveLength(0);

    await advance(1);
    expect(userSearchCalls()).toEqual(['/api/v1/users?q=ada&limit=20']);
  });

  it('restarts the 600ms window on every keystroke (only one call fires)', async () => {
    useDebounceTimers();
    render(<UsersTab targetTabId={1} />);
    runtimeSendMessage.mockClear();
    const input = userSearchInput();

    setValue(input, 'ad');
    await advance(500);
    setValue(input, 'ada');
    await advance(500);
    expect(userSearchCalls()).toHaveLength(0);

    await advance(100);
    expect(userSearchCalls()).toEqual(['/api/v1/users?q=ada&limit=20']);
  });

  it('does not search for queries shorter than 2 characters', async () => {
    useDebounceTimers();
    render(<UsersTab targetTabId={1} />);
    runtimeSendMessage.mockClear();

    typeInto(userSearchInput(), 'a');
    await advance(1000);

    expect(userSearchCalls()).toHaveLength(0);
  });

  it('still fires exactly once when unrelated re-renders happen mid-debounce', async () => {
    useDebounceTimers();
    const { rerender } = render(<UsersTab targetTabId={1} currentGroupId="x0" />);
    runtimeSendMessage.mockClear();

    typeInto(userSearchInput(), 'ada');

    // Prop identity churn that must NOT reschedule the debounce timer. If
    // handleSearch loses its memoized identity the effect re-runs forever.
    for (let i = 0; i < 5; i++) {
      rerender(<UsersTab targetTabId={1} currentGroupId={`x${i}`} />);
      await advance(50);
    }
    await advance(600);

    expect(userSearchCalls()).toEqual(['/api/v1/users?q=ada&limit=20']);
  });

  it('re-searches when targetTabId changes', async () => {
    useDebounceTimers();
    const { rerender } = render(<UsersTab targetTabId={1} />);
    typeInto(userSearchInput(), 'ada');
    await advance(600);
    runtimeSendMessage.mockClear();

    rerender(<UsersTab targetTabId={2} />);
    await advance(600);

    expect(userSearchCalls()).toHaveLength(1);
    // The scheduler message carries the new tab id.
    expect(runtimeSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: '/api/v1/users?q=ada&limit=20', tabId: 2 }),
    );
  });

  it('CHARACTERIZED (quirk): backspacing to 1 char leaves stale results on screen', async () => {
    useDebounceTimers();
    route(/^\/api\/v1\/users\?q=/, () => ({
      success: true,
      data: [oktaUser({ id: 'u9', profile: { firstName: 'Grace', lastName: 'Hopper' } })],
    }));
    render(<UsersTab targetTabId={1} />);
    const input = userSearchInput();

    typeInto(input, 'gra');
    await advance(600);
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument();

    runtimeSendMessage.mockClear();
    setValue(input, 'g'); // <2 chars: early-returns WITHOUT clearing searchResults
    await advance(1000);

    expect(userSearchCalls()).toHaveLength(0);
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument();

    setValue(input, ''); // only reaching 0 chars clears the results
    await advance(0);
    expect(screen.queryByText('Grace Hopper')).not.toBeInTheDocument();
  });

  it('routes user search through the background scheduler, never a direct content call (§8)', async () => {
    useDebounceTimers();
    render(<UsersTab targetTabId={1} />);
    runtimeSendMessage.mockClear();

    typeInto(userSearchInput(), 'ada');
    await advance(600);

    expect(userSearchCalls()).toHaveLength(1);
    expect(tabCalls('searchUsers')).toHaveLength(0);
  });
});

// 2. Admin navigation never hijacks the tab: detection alone fetches nothing, and
//    a load happens only when asked for. Accepting the masthead handoff offer sets
//    `selectedUserId`, the same `loadUserById` path, so each case asks through it.
//    That the offer renders, and dismissal behaviour, belong to
//    `useEntityHandoff.test.ts` and the panel top's `HandoffFold` stories.
describe('admin navigation never hijacks the tab', () => {
  const detected = {
    userInfo: { userId: 'u1', userName: 'Ada Lovelace', userStatus: 'ACTIVE' },
    isLoading: false,
    oktaOrigin: null,
  };

  it('does NOT auto-fetch on detection, and loads only when asked', async () => {
    userContext.current = { ...detected };
    route(/^\/api\/v1\/users\/u1$/, () => ({ success: true, data: oktaUser() }));
    const { rerender } = render(<UsersTab targetTabId={1} />);

    // Detection alone fetches nothing.
    expect(userDetailCalls()).toHaveLength(0);

    rerender(<UsersTab targetTabId={1} selectedUserId="u1" />);

    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeInTheDocument();
    expect(userDetailCalls()).toEqual(['/api/v1/users/u1']);
    expect(userGroupsCalls()).toHaveLength(1);
  });

  it('never auto-fetches across parent re-renders', async () => {
    userContext.current = { ...detected };
    const { rerender } = render(<UsersTab targetTabId={1} currentGroupId="a" />);

    for (let i = 0; i < 3; i++) {
      rerender(<UsersTab targetTabId={1} currentGroupId={`b${i}`} />);
      await flush();
    }

    expect(userDetailCalls()).toHaveLength(0);
  });

  it('surfaces an error when the requested load fails', async () => {
    userContext.current = {
      userInfo: { userId: 'u1', userName: 'Ada Lovelace' },
      isLoading: false,
      oktaOrigin: null,
    };
    route(/^\/api\/v1\/users\/u1$/, () => ({ success: false, error: 'boom' }));
    render(<UsersTab targetTabId={1} selectedUserId="u1" />);

    expect(await screen.findByText('boom')).toBeInTheDocument();
  });
});

// 3. Manual user selection → membership analysis (in-file heuristic, AS-IS).
//    A row carries one verdict badge from `membershipVerdict` — `Rule`, `Direct`,
//    `App`, `Unresolved`. Read every badge *inside its row*: the pane header
//    carries a filter pill per bucket with the same four words.
describe('membership classification (in-file heuristic)', () => {
  beforeEach(() => {
    // searchUsers strategy 1 (`q=`) returns the user so selection has a result.
    route(/^\/api\/v1\/users\?q=/, () => ({ success: true, data: [oktaUser()] }));
  });

  it('classifies an APP_GROUP as RULE_BASED regardless of rules', async () => {
    route(USER_GROUPS, () => ({
      success: true,
      data: [rawGroup({ id: 'g2', type: 'APP_GROUP', profile: { name: 'Salesforce' } })],
    }));

    render(<UsersTab targetTabId={1} />);
    // real-timer search (600ms) drives selection
    fireEvent.change(userSearchInput(), { target: { value: 'ada' } });
    fireEvent.click(await adaResultRow());

    // An app-mastered group is still not reported as a manual add: `App` is the
    // RULE_BASED-with-no-rule branch of the classifier, named for what it is.
    const salesforce = await membershipRow('Salesforce');
    expect(within(salesforce).getByText('App')).toBeInTheDocument();
    expect(within(salesforce).queryByText(/^Direct/)).not.toBeInTheDocument();
  });

  it('classifies a group with a matching ACTIVE rule as RULE_BASED and shows the rule', async () => {
    route(USER_GROUPS, () => ({ success: true, data: [rawGroup()] }));
    route(GROUP_RULES, () => ({ success: true, data: [activeRule()] }));

    render(<UsersTab targetTabId={1} />);
    fireEvent.change(userSearchInput(), { target: { value: 'ada' } });
    fireEvent.click(await adaResultRow());

    expect(within(await membershipRow('Engineering')).getByText('Rule')).toBeInTheDocument();
    // Named twice by design: once in the always-visible answer chip, once as the
    // navigable chip inside the evidence disclosure.
    expect(screen.getAllByText(/Eng auto-assign/).length).toBeGreaterThan(0);
  });

  it('classifies a group with no active rules as DIRECT', async () => {
    route(USER_GROUPS, () => ({ success: true, data: [rawGroup()] }));

    render(<UsersTab targetTabId={1} />);
    fireEvent.change(userSearchInput(), { target: { value: 'ada' } });
    fireEvent.click(await adaResultRow());

    expect(within(await membershipRow('Engineering')).getByText('Direct')).toBeInTheDocument();
    // The wording `membershipSourceLine` gives every surface. An inferred `DIRECT`
    // reads the same caption; the badge treatment and hover explanation carry the
    // difference, both pinned in `GroupMembershipsList.test.tsx`.
    expect(screen.getByText('Added directly')).toBeInTheDocument();
  });

  // Both of this tab's rule sources hand the classifier `FormattedRule`s, which
  // carry exclusions as `excludedUserIds`; the classifier reads either shape, so
  // an excluded user is never credited to the rule that excludes them.
  it('classifies an excluded user as Direct even when an active rule targets the group', async () => {
    route(USER_GROUPS, () => ({ success: true, data: [rawGroup()] }));
    route(GROUP_RULES, () => ({
      success: true,
      data: [activeRule({ conditions: { people: { users: { exclude: ['u1'] } } } })],
    }));

    render(<UsersTab targetTabId={1} />);
    fireEvent.change(userSearchInput(), { target: { value: 'ada' } });
    fireEvent.click(await adaResultRow());

    // Excluded from the only rule that targets the group, so the membership is a
    // manual add, and the rule is not named as its source.
    const engineering = await membershipRow('Engineering');
    expect(within(engineering).getByText('Direct')).toBeInTheDocument();
    // `/^Rule/` covers every badge the defect would produce (`Rule`, `Rule · n`).
    expect(within(engineering).queryByText(/^Rule/)).not.toBeInTheDocument();
  });

  // `useUserMemberships` distinguishes "the org has no rules" from "we could not
  // obtain the rules" and reports the latter as unclassified — a failed rules
  // fetch must never manufacture a confident DIRECT.
  it('reports memberships as UNKNOWN, not a confident DIRECT, when rules cannot be fetched', async () => {
    route(USER_GROUPS, () => ({ success: true, data: [rawGroup()] }));
    route(GROUP_RULES, () => ({ success: false, error: 'nope' }));

    render(<UsersTab targetTabId={1} />);
    fireEvent.change(userSearchInput(), { target: { value: 'ada' } });
    fireEvent.click(await adaResultRow());

    const engineering = await membershipRow('Engineering');
    expect(within(engineering).getByText('Unresolved')).toBeInTheDocument();
    // Scoped to the row: the pane header offers a `Direct` filter pill, so an
    // unscoped negative would match the pill. `/^Direct/` covers the deduced badge
    // too, which is the same overclaim in a warning colour.
    expect(within(engineering).queryByText(/^Direct/)).not.toBeInTheDocument();
    // ...and nothing claims the user was hand-added. `membershipSourceLine` words
    // every manual add as `Added directly`, which the DIRECT case above pins.
    expect(within(engineering).queryByText(/added directly/i)).not.toBeInTheDocument();
    // the rules-fetch failure is swallowed — no error banner.
    expect(screen.queryByText('nope')).not.toBeInTheDocument();
  });
});

// 3b. Compare entry point: the selected-user actions expose a Compare button, which
//     pushes a comparison view onto the tab's view stack rather than opening a dialog.
describe('compare entry point', () => {
  async function renderWithSelectedUser() {
    userContext.current = {
      userInfo: { userId: 'u1', userName: 'Ada Lovelace', userStatus: 'ACTIVE' },
      isLoading: false,
      oktaOrigin: null,
    };
    route(USER_GROUPS, () => ({ success: true, data: [] }));
    route(/^\/api\/v1\/users\/u1$/, () => ({ success: true, data: oktaUser() }));
    // Under the panel's address bar, which is where the way back up now lives.
    render(withAddressBar('users', <UsersTab targetTabId={1} selectedUserId="u1" />));
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
  }

  /** The panel's address bar. */
  const address = () => within(screen.getByRole('navigation', { name: 'Address' }));

  it('pushes the comparison view from the Compare action', async () => {
    await renderWithSelectedUser();

    // On the detail rung, one below the root: the header names the user being read.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ada Lovelace');
    expect(address().queryByRole('button', { name: 'Ada Lovelace' })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Compare/ }));
    });

    // A pushed view, not a dialog: the tab's single PageHeader swaps its contents
    // in place and grows a back affordance.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Compare users');
    expect(address().getByRole('button', { name: 'Ada Lovelace' })).toBeInTheDocument();
  });
});

// 4. Lifecycle confirm flow (real useOktaApi → scheduler). The verbs live in the
//    action strip's second tier, which `renderWithActiveUser` opens.
describe('lifecycle actions', () => {
  async function renderWithActiveUser() {
    userContext.current = {
      userInfo: { userId: 'u1', userName: 'Ada Lovelace', userStatus: 'ACTIVE' },
      isLoading: false,
      oktaOrigin: null,
    };
    route(USER_GROUPS, () => ({ success: true, data: [] }));
    route(/^\/api\/v1\/users\/u1$/, () => ({ success: true, data: oktaUser() }));
    render(<UsersTab targetTabId={1} selectedUserId="u1" />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    // The account-state verbs sit in the strip's second tier, behind `ActionBar`'s
    // own **More**. Opening it issues nothing, which the endpoint assertions prove.
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    // Drop the load's scheduler calls so per-test assertions see only what follows.
    runtimeSendMessage.mockClear();
  }

  it('suspends an ACTIVE user: exact copy, one getUserById refresh, badge flips, profile kept', async () => {
    route(/\/lifecycle\/suspend/, () => ({ success: true }));
    await renderWithActiveUser();
    // The post-suspend getUserById refresh — same endpoint as the load, so this
    // later registration wins (last-registered-wins router).
    route(/^\/api\/v1\/users\/u1$/, () => ({
      success: true,
      data: { id: 'u1', status: 'SUSPENDED', profile: { firstName: 'Ada', lastName: 'Lovelace' } },
    }));

    fireEvent.click(screen.getByRole('button', { name: 'Suspend user' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    });
    await flush();

    expect(
      await screen.findByText('User suspended successfully. They can no longer sign in.'),
    ).toBeInTheDocument();
    // Exactly one GET /users/u1 after the load: the status refresh.
    expect(schedulerEndpoints().filter((e) => e === '/api/v1/users/u1')).toHaveLength(1);
    // Status-only patch: the badge flips but profile.department survives. The
    // refresh response carries no `profile` at all, so a merge that took it
    // wholesale would lose the department — hence reading a profile attribute
    // rather than the status alone.
    expect(screen.getAllByText('SUSPENDED').length).toBeGreaterThan(0);
    // The pane defers the org's profile-schema read until it is first asked for,
    // so the attributes land a tick after the tab does.
    fireEvent.click(screen.getByRole('tab', { name: /^Profile/ }));
    expect(await screen.findByText('Engineering')).toBeInTheDocument();
  });

  it('resetPassword skips the getUserById refresh and reloads no memberships', async () => {
    route(/\/lifecycle\/reset_password/, () => ({ success: true }));
    await renderWithActiveUser();
    tabsSendMessage.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send Reset Email' }));
    });
    await flush();

    // Copy only: the four password modes each state what they did, and this is
    // the reset-email one. What the case is actually about — no status refresh,
    // no membership reload — is asserted unchanged below.
    expect(
      await screen.findByText('Password reset email sent. The link is one-time and expires.'),
    ).toBeInTheDocument();
    expect(schedulerEndpoints()).not.toContain('/api/v1/users/u1');
    // no membership reload after reset.
    expect(userGroupsCalls()).toHaveLength(0);
  });

  it('shows a danger result message when the lifecycle call fails', async () => {
    route(/\/lifecycle\/suspend/, () => ({
      success: false,
      status: 403,
      error: 'SENTINEL-errorSummary',
    }));
    await renderWithActiveUser();

    fireEvent.click(screen.getByRole('button', { name: 'Suspend user' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    });
    await flush();

    // Deliberate behaviour change: Okta's own text is replaced by the typed sentence.
    expect(
      await screen.findByText('The operation failed. Your admin role does not allow this.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/SENTINEL/)).not.toBeInTheDocument();
  });
});

// 5. Add-to-Group group search (300ms debounce): searchGroups is memoized and
//    stable, so the traffic stays bounded. Pinned here to keep it that way.
describe('add-to-group: 300ms group search (memoized searchGroups)', () => {
  async function openModal() {
    userContext.current = {
      userInfo: { userId: 'u1', userName: 'Ada Lovelace', userStatus: 'ACTIVE' },
      isLoading: false,
      oktaOrigin: null,
    };
    route(USER_GROUPS, () => ({ success: true, data: [] }));
    route(/^\/api\/v1\/users\/u1$/, () => ({ success: true, data: oktaUser() }));
    render(<UsersTab targetTabId={1} selectedUserId="u1" />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    runtimeSendMessage.mockClear();
    // The row verb is "Add group" so both row verbs seat at the 360px panel floor;
    // the modal it opens keeps its own title.
    fireEvent.click(screen.getByRole('button', { name: 'Add group' }));
  }

  it('fires exactly one /api/v1/groups search 300ms after typing and does NOT loop', async () => {
    route(/\/api\/v1\/groups\?q=/, () => ({
      success: true,
      data: [rawGroup({ id: 'g5', profile: { name: 'Design', description: '' } })],
    }));
    await openModal();
    runtimeSendMessage.mockClear();

    // switch to fake timers only after the async modal setup has settled.
    useDebounceTimers();
    setValue(groupSearchInput(), 'des');

    await advance(299);
    expect(schedulerEndpoints().filter((e) => e.startsWith('/api/v1/groups?q='))).toHaveLength(0);

    await advance(1);
    let groupSearches = schedulerEndpoints().filter((e) => e.startsWith('/api/v1/groups?q='));
    expect(groupSearches).toHaveLength(1);

    // Let a lot of time pass with no further typing: a stable searchGroups means
    // the effect does not re-arm, so the count must NOT climb.
    await advance(3000);
    groupSearches = schedulerEndpoints().filter((e) => e.startsWith('/api/v1/groups?q='));
    expect(groupSearches).toHaveLength(1);
    expect(groupSearches[0]).toBe('/api/v1/groups?q=des&limit=20');
  });

  it('does not search group queries shorter than 2 characters', async () => {
    route(/\/api\/v1\/groups\?q=/, () => ({ success: true, data: [] }));
    await openModal();
    runtimeSendMessage.mockClear();

    useDebounceTimers();
    setValue(groupSearchInput(), 'd');
    await advance(1000);

    expect(schedulerEndpoints().filter((e) => e.startsWith('/api/v1/groups?q='))).toHaveLength(0);
  });
});
