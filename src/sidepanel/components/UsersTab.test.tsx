/**
 * CHARACTERIZATION TESTS for UsersTab.
 *
 * These pin the behavior of UsersTab **as it exists today**, ahead of its §7
 * decomposition. Several assertions deliberately encode behavior that is arguably
 * a bug (the <2-char branch that does not clear results, the merged single `error`
 * channel, the in-file membership heuristic that ignores rule exclusion lists).
 * Do NOT "fix" a test here — if the behavior should change, change it in its own
 * commit and flip the matching assertion there.
 *
 * Harness: after §8, UsersTab makes NO direct `chrome.tabs.sendMessage` reads —
 * every read/write (searchUsers, getUserDetails, the membership groups + rules
 * reads, and the write path: suspend / unsuspend / resetPassword / getUserById /
 * searchGroups / addUserToGroup) goes through the REAL `useOktaApi` →
 * `chrome.runtime.sendMessage({ action: 'scheduleApiRequest', endpoint })`. We mock
 * the runtime surface (exactly as `GroupsTab.test.tsx` / `hooks/useOktaApi.test.ts`
 * do) and drive the real hook so scheduler traffic and the memoized-identity fix
 * (commit 6863313) are both observable; the `tabsSendMessage` stub only lets one
 * assertion confirm the old searchUsers tab bypass is gone.
 *
 * Timer discipline: fake ONLY `setTimeout`/`clearTimeout` — vitest's default set
 * also stubs queueMicrotask/nextTick, which deadlocks Testing Library's async
 * wrapper (this is what hung the session-4 suite). Debounce tests drive the input
 * with synchronous `fireEvent`; async-only tests use real timers + `findBy`.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, within } from '@testing-library/react';
import UsersTab from './UsersTab';

// ---------------------------------------------------------------------------
// Hook / module test doubles
// ---------------------------------------------------------------------------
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

// RulesCache is chrome.storage-backed; stub it so nothing under test reaches
// real extension storage. It is no longer where membership analysis gets its
// rule inventory — since D-029b that is the org snapshot, and with none seeded
// here the hook falls through to the `/api/v1/groups/rules` listing, which the
// route table already drives. Every case below declares its rules there.
vi.mock('../../shared/rulesCache', () => ({
  RulesCache: { get: vi.fn().mockResolvedValue(null), set: vi.fn() },
}));

// addUserToGroup logs an undo action on success.
vi.mock('../../shared/undoManager', () => ({
  logAction: vi.fn(),
  logBulkRemoveAction: vi.fn(),
  logBulkAddAction: vi.fn(),
}));

// ---------------------------------------------------------------------------
// chrome mocks
// ---------------------------------------------------------------------------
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

/** §8: scheduler GETs for a single user's details, e.g. `/api/v1/users/u1`. */
function userDetailCalls() {
  return schedulerEndpoints().filter((e) => /^\/api\/v1\/users\/[^/?]+$/.test(e));
}

/**
 * §8: strategy-1 (`q=`) scheduler calls — one per committed user-search cycle. The
 * search issues `search=`/`filter=` fallbacks only when `q=` returns nothing, so
 * counting `q=` calls is the debounce signal, independent of the fallback chain.
 */
function userSearchCalls() {
  return schedulerEndpoints().filter((e) => /^\/api\/v1\/users\?q=/.test(e));
}

/** §8: scheduler GETs for a user's group memberships, e.g. `/api/v1/users/u1/groups`. */
const USER_GROUPS = /^\/api\/v1\/users\/[^/?]+\/groups/;
function userGroupsCalls() {
  return schedulerEndpoints().filter((e) => USER_GROUPS.test(e));
}

/** §8: the scheduler GET for the group-rules read (membership analysis on a cache miss). */
const GROUP_RULES = /^\/api\/v1\/groups\/rules/;

// ---------------------------------------------------------------------------
// fixtures
// ---------------------------------------------------------------------------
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
 * An ACTIVE rule feeding `g1`, raw — as the `/api/v1/groups/rules` listing
 * returns it and the panel formats it in-panel.
 *
 * It used to be declared in the display shape and handed to the classifier
 * through the `RulesCache` stub; the inventory now arrives over the same
 * scheduler path as everything else here, so the fixture states the raw shape
 * Okta actually sends (D-029b).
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

// ---------------------------------------------------------------------------
// timer helpers (mirrors GroupsTab.test.tsx)
// ---------------------------------------------------------------------------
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
 * One membership row, scoped by the group id the row carries.
 *
 * Scoping is mandatory rather than tidy: the Groups pane header renders a filter
 * pill for every bucket (`Rule`, `Direct`, `App`, `Unresolved`), so an unscoped
 * query for a verdict finds the pill instead of the row's answer — and an
 * unscoped *negative* would fail against the pill for the wrong reason.
 *
 * **Async on purpose — do not make this a bare `getByRole` again.** Callers used to
 * await `findByText(groupName)` first and then call a synchronous version of this
 * helper. That wait did not wait: the fixtures give the user a `department` of
 * `Engineering` *and* a group named `Engineering`, and the detail rung keeps all
 * three panes mounted (ADR-0018), so `findByText('Engineering')` resolved against
 * the Profile pane's department `<span>` the moment the user was selected — while
 * the membership list was still loading and no `<h4>` existed at all. The row
 * lookup then raced the membership load and lost whenever the runner was slow
 * enough, which is why this passed locally and failed on CI. Waiting on the row's
 * own heading is the wait the callers always meant.
 *
 * The explicit timeout matches the `adaResultRow()` wait the same tests already
 * use to await the search results. Reaching a row costs a
 * three-request chain — user search, then `/users/{id}/groups`, then the rules read
 * the analysis needs — so RTL's 1000ms default is the wrong budget for it on a
 * loaded runner. Every assertion the callers make is unchanged; only the patience
 * of the wait is.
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
  // §8: searchUsers is a scheduler read now (`GET /api/v1/users?q=|search=|filter=`).
  route(/^\/api\/v1\/users\?/, () => ({ success: true, data: [] }));
  route(USER_GROUPS, () => ({ success: true, data: [] }));
  // §8: the group-rules read (membership analysis on a cache miss) is a scheduler
  // read now; raw empty rules by default (the helper formats them in-panel).
  route(GROUP_RULES, () => ({ success: true, data: [] }));
  // §8: getUserDetails is now a scheduler read (`GET /api/v1/users/{id}`); the
  // detected-user tests that actually Load route it explicitly (no blanket default,
  // so the lifecycle tests' own `/api/v1/users/u1` route is never shadowed).

  // UsersTab makes no direct chrome.tabs.sendMessage calls after §8; the stub only
  // lets `tabCalls('searchUsers')` assert the old bypass is gone (always zero).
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

// ===========================================================================
// 1. User-search debounce (600ms, min 2 chars) — bounded sendMessage traffic.
//    A handleSearch identity regression here fails silently (search stops).
// ===========================================================================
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

// ===========================================================================
// 2. Admin navigation never hijacks the tab.
//
//    RETARGETED (ADR-0022). This block used to drive the tab's own
//    detected-user banner: a row inside the tab body offering to load whichever
//    user the admin console had open. The banner is deleted, generalised into
//    the masthead's handoff offer (`useEntityHandoff`), which asks the same
//    question for every detectable kind and costs no row.
//
//    The property these cases exist for is unchanged and is what they still
//    assert: **detection alone fetches nothing**, and a load happens only when
//    it is asked for. Accepting the offer sets `selectedUserId`, which lands on
//    the identical `loadUserById` path the banner's Load button called, so each
//    case below asks through the control that now asks.
//
//    Two assertions moved rather than went: that the offer is shown at all, and
//    that dismissing it hides it for that entity and returns it for a different
//    one. Neither is this tab's business any more — they are covered by
//    `useEntityHandoff.test.ts` and the `ContextBar` handoff stories.
// ===========================================================================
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
    // §8: the details read and the membership groups read now route through the scheduler.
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

// ===========================================================================
// 3. Manual user selection → membership analysis (in-file heuristic, AS-IS).
//
//    RETARGETED (ADR-0022(3)): the row no longer prints the raw membership enum
//    (`RULE BASED` / `DIRECT` / `UNKNOWN`) beside a second group-type badge. It
//    carries one verdict badge from `membershipVerdict`, which is that same
//    classification stated in the reader's vocabulary — `Rule`, `Direct`, `App`,
//    `Unresolved` — so each assertion below reads the badge the row now wears
//    instead of the enum it used to print. Every badge is read *inside its row*:
//    the pane header carries a filter pill per bucket with the same four words.
// ===========================================================================
describe('membership classification (in-file heuristic)', () => {
  beforeEach(() => {
    // §8: searchUsers strategy 1 (`q=`) returns the user so selection has a result.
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
    // Named twice by design (ADR-0030's B2 row): once in the always-visible
    // answer chip, once as the navigable chip inside the evidence disclosure.
    expect(screen.getAllByText(/Eng auto-assign/).length).toBeGreaterThan(0);
  });

  it('classifies a group with no active rules as DIRECT', async () => {
    route(USER_GROUPS, () => ({ success: true, data: [rawGroup()] }));

    render(<UsersTab targetTabId={1} />);
    fireEvent.change(userSearchInput(), { target: { value: 'ada' } });
    fireEvent.click(await adaResultRow());

    expect(within(await membershipRow('Engineering')).getByText('Direct')).toBeInTheDocument();
    // The row states this in the wording `membershipSourceLine` gives every
    // surface, rather than a sentence unique to this one. A `DIRECT` the
    // classifier only *inferred* reads the same caption; the difference between
    // a deduction and a proven manual add is carried by the badge treatment and
    // the hover explanation, both pinned in `GroupMembershipsList.test.tsx`.
    expect(screen.getByText('Added directly')).toBeInTheDocument();
  });

  // FLIPPED (ADR-0012, D-048): this case spent one release as
  // "CHARACTERIZED (defect): over-attributes an excluded user to the rule that
  // excludes them", asserting the hedged `Rule?` badge. It pinned a real defect.
  // Both of this tab's rule sources hand the classifier `FormattedRule`s, and
  // `formatRuleForDisplay` used to drop `conditions` outright — so the exclusion
  // list never reached `membershipAnalysis.isUserExcludedFromRule`, which
  // therefore answered `false` for every rule on this surface and credited the
  // rule that excludes the user. The formatter now carries the exclusions as
  // `excludedUserIds` and the classifier reads either shape, so the assertion
  // returns to what it made before `D-029b` made the hole visible: `Direct`,
  // with the rule unnamed.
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
    // RETARGETED (ADR-0022 §3): this named the hedged badge `Rule?`, which no
    // label produces any more — the negative had become unfailable. `/^Rule/`
    // covers every badge the defect would now produce (`Rule`, `Rule · n`), the
    // same shape as the `/^Direct/` negative in the UNKNOWN case below.
    expect(within(engineering).queryByText(/^Rule/)).not.toBeInTheDocument();
  });

  // FLIPPED (ADR-0012): this case used to assert `expect(screen.getByText('DIRECT'))`
  // under the title "CHARACTERIZED: degrades to all-DIRECT (no error) when rules
  // cannot be fetched". It pinned a defect — with no rule inventory every group
  // looks untargeted, so the heuristic answered DIRECT / `attribution: 'exact'`
  // for all of them: a confident "added by hand" manufactured out of a failed
  // fetch, and one the group view (which reads Okta's own
  // `_embedded['group-rules']`) would flatly contradict. `useUserMemberships` now
  // distinguishes "the org has no rules" from "we could not obtain the rules" and
  // reports the latter as unclassified (ADR-0020). The no-error-banner half of the
  // old assertion is unchanged and still pinned below: a rules-fetch failure
  // degrades the answer, it does not fail the load.
  it('reports memberships as UNKNOWN, not a confident DIRECT, when rules cannot be fetched', async () => {
    route(USER_GROUPS, () => ({ success: true, data: [rawGroup()] }));
    route(GROUP_RULES, () => ({ success: false, error: 'nope' }));

    render(<UsersTab targetTabId={1} />);
    fireEvent.change(userSearchInput(), { target: { value: 'ada' } });
    fireEvent.click(await adaResultRow());

    const engineering = await membershipRow('Engineering');
    expect(within(engineering).getByText('Unresolved')).toBeInTheDocument();
    // Scoped to the row on purpose: the pane header now offers a `Direct` filter
    // pill, so an unscoped negative would match the pill and fail for a reason
    // that has nothing to do with the classification. `/^Direct/` covers the
    // deduced badge too, which is the same overclaim in a warning colour.
    expect(within(engineering).queryByText(/^Direct/)).not.toBeInTheDocument();
    // ...and nothing claims the user was hand-added. RETARGETED — and it was
    // VACUOUS as written: the sentence this named ("This user was added directly
    // to the group (not through a rule)") exists in no state of the app any more,
    // so the negative could never have failed. Every claim of a manual add is
    // worded by `membershipSourceLine` now — `Added directly` — which the DIRECT
    // case above asserts is what a real one looks like, so this negative can
    // fail again.
    expect(within(engineering).queryByText(/added directly/i)).not.toBeInTheDocument();
    // the rules-fetch failure is swallowed — no error banner.
    expect(screen.queryByText('nope')).not.toBeInTheDocument();
  });
});

// ===========================================================================
// 3b. Compare entry point: the selected-user actions expose a Compare button.
//     It now PUSHES a comparison view onto the tab's view stack (ADR-0016)
//     instead of opening a dialog; the Overview tab still hosts the same feature
//     in a modal, which the retired Overview dialog's suite covered.
// ===========================================================================
describe('compare entry point', () => {
  async function renderWithSelectedUser() {
    userContext.current = {
      userInfo: { userId: 'u1', userName: 'Ada Lovelace', userStatus: 'ACTIVE' },
      isLoading: false,
      oktaOrigin: null,
    };
    route(USER_GROUPS, () => ({ success: true, data: [] }));
    route(/^\/api\/v1\/users\/u1$/, () => ({ success: true, data: oktaUser() }));
    // RETARGET (ADR-0022): the detected-user banner's Load is now the masthead
    // handoff's accept, which sets `selectedUserId` — the same `loadUserById`
    // path. This is a locator, not an assertion.
    render(<UsersTab targetTabId={1} selectedUserId="u1" />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
  }

  it('pushes the comparison view from the Compare action', async () => {
    await renderWithSelectedUser();

    // On the detail rung, one below the root: the header names the user being
    // read (it used to say "User Search" even here), and there is no comparison.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ada Lovelace');
    expect(screen.queryByRole('button', { name: 'Back to user' })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Compare/ }));
    });

    // A pushed view, not a dialog: the tab's single PageHeader swaps its contents
    // in place (ADR-0008) and grows a back affordance.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Compare users');
    expect(screen.getByRole('button', { name: 'Back to user' })).toBeInTheDocument();
  });
});

// ===========================================================================
// 4. Lifecycle confirm flow (real useOktaApi → scheduler).
//
//    RETARGETED (ADR-0022(3)): the verbs moved out of a `Lifecycle Actions` card
//    into the action strip's second tier, behind the **Manage** disclosure, and
//    their labels are sentence case. `renderWithActiveUser` opens that band, so
//    the copy, the endpoint counting and the profile-preservation assertions
//    under it are the ones written before the rework.
// ===========================================================================
describe('lifecycle actions', () => {
  async function renderWithActiveUser() {
    userContext.current = {
      userInfo: { userId: 'u1', userName: 'Ada Lovelace', userStatus: 'ACTIVE' },
      isLoading: false,
      oktaOrigin: null,
    };
    route(USER_GROUPS, () => ({ success: true, data: [] }));
    // §8: the banner Load fetches details through the scheduler (getUserDetails).
    route(/^\/api\/v1\/users\/u1$/, () => ({ success: true, data: oktaUser() }));
    // RETARGET (ADR-0022): the tab's detected-user banner is gone, generalised
    // into the masthead's handoff offer. Accepting that offer sets
    // `selectedUserId`, which lands on the identical `loadUserById` path the
    // banner's Load button called — so this is the same load, asked for the
    // same way, through the control that now asks.
    render(<UsersTab targetTabId={1} selectedUserId="u1" />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    // The account-state verbs are one press away, in the strip's second tier.
    // Opening it issues nothing, which the endpoint assertions below still prove.
    // The control that opens the tier is `ActionBar`'s own **More** — it was a
    // per-page button labelled "Manage" until ADR-0038 moved the disclosure into
    // the shared strip. A helper locator, not an assertion (ADR-0022(3)).
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    // Drop the load's scheduler calls so per-test assertions see only what follows.
    runtimeSendMessage.mockClear();
  }

  it('suspends an ACTIVE user: exact copy, one getUserById refresh, badge flips, profile kept', async () => {
    route(/\/lifecycle\/suspend/, () => ({ success: true }));
    await renderWithActiveUser();
    // §8: the post-suspend getUserById refresh — same endpoint as the load, so this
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
    // status-only patch: badge flips but profile.department survives. The refresh
    // response carries no `profile` at all, so a merge that took it wholesale would
    // lose the department — which is the invariant, and the reason this reads a
    // profile attribute rather than the status alone. It is read from the rung's
    // Profile pane now that the profile card is gone (ADR-0032): same invariant,
    // same fixture value, one click further in.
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

    expect(await screen.findByText('Password reset email sent successfully.')).toBeInTheDocument();
    expect(schedulerEndpoints()).not.toContain('/api/v1/users/u1');
    // no membership reload after reset.
    expect(userGroupsCalls()).toHaveLength(0);
  });

  it('shows a danger result message when the lifecycle call fails', async () => {
    route(/\/lifecycle\/suspend/, () => ({ success: false, error: 'cannot suspend' }));
    await renderWithActiveUser();

    fireEvent.click(screen.getByRole('button', { name: 'Suspend user' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    });
    await flush();

    expect(await screen.findByText('cannot suspend')).toBeInTheDocument();
  });
});

// ===========================================================================
// 5. Add-to-Group group search (300ms debounce) — bounded, memoized searchGroups.
//    The FINDING (commit 6863313): searchGroups is now stable, so the old
//    ~3x/sec loop is fixed. Pin it BOUNDED to lock that in.
// ===========================================================================
describe('add-to-group: 300ms group search (memoized searchGroups)', () => {
  async function openModal() {
    userContext.current = {
      userInfo: { userId: 'u1', userName: 'Ada Lovelace', userStatus: 'ACTIVE' },
      isLoading: false,
      oktaOrigin: null,
    };
    route(USER_GROUPS, () => ({ success: true, data: [] }));
    // §8: the banner Load fetches details through the scheduler (getUserDetails).
    route(/^\/api\/v1\/users\/u1$/, () => ({ success: true, data: oktaUser() }));
    // RETARGET (ADR-0022): the tab's detected-user banner is gone, generalised
    // into the masthead's handoff offer. Accepting that offer sets
    // `selectedUserId`, which lands on the identical `loadUserById` path the
    // banner's Load button called — so this is the same load, asked for the
    // same way, through the control that now asks.
    render(<UsersTab targetTabId={1} selectedUserId="u1" />);
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    runtimeSendMessage.mockClear();
    // "Add to Group" shortened to "Add group" under ADR-0038 so both row verbs
    // still seat at the 360px panel floor. The modal it opens keeps its own title.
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
