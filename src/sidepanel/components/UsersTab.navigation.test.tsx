/**
 * Push/pop sub-navigation tests for UsersTab, mirroring
 * `GroupsTab.navigation.test.tsx`.
 *
 * These pin the contract the pushed comparison view depends on: the search +
 * profile body is **hidden, never unmounted**, the comparison renders as its
 * sibling, focus moves in and comes back to the Compare button, and the cross-tab
 * deep-link still lands on a profile rather than being swallowed by a pushed view.
 *
 * Three cases below each pin one load-bearing quirk:
 *
 * 1. **The reset.** `useUserComparison`'s reset effect is the only thing stopping a
 *    finished comparison from reappearing; it is keyed on `isActive`, which the
 *    Users tab feeds from `!nav.isRoot`.
 * 2. **The search gate.** A mounted-but-popped comparison must issue nothing, so
 *    `useUserSearch`'s debounce is gated on `searchEnabled` — pushed *and* the tab shown.
 * 3. **The dep arrays.** `useUserComparison`'s membership load and
 *    `useComparisonApps`' app load are keyed on `[comparedUser]` only, behind
 *    load-bearing eslint-disables; widening those deps would turn each into a fan-out.
 *
 * Message passing is chrome-based (not fetch), so MSW does not apply — the chrome
 * messaging surface is mocked as in `UsersTab.test.tsx`, keeping the whole
 * `useOktaApi` → scheduler stack real.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render as rtlRender, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import UsersTab from './UsersTab';
import { withAddressBar } from '../../test/harness/addressBar';
import { usePanelAddress } from '../contexts/PanelAddressContext';

// The way back up is the panel's address bar, fed by what the tab's header
// publishes — so every render (and rerender) carries the real one.
const render = (ui: ReactElement) =>
  rtlRender(ui, {
    wrapper: ({ children }: { children: ReactNode }) => withAddressBar('users', children),
  });

/** The panel's address bar. */
const address = () => within(screen.getByRole('navigation', { name: 'Address' }));
/** The section label, a button below the root: pops back to the search. */
const backToSearch = () => address().getByRole('button', { name: 'Users' });
/** The user's crumb, a button only on the comparison rung: back to the profile. */
const backToUser = () => address().getByRole('button', { name: 'Ada Lovelace' });
const queryBackToUser = () => address().queryByRole('button', { name: 'Ada Lovelace' });

// Hook / module test doubles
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

// addUserToGroup logs an undo action on success; not under test here.
vi.mock('../../shared/undoManager', () => ({
  logAction: vi.fn(),
  logBulkRemoveAction: vi.fn(),
  logFailedMembershipRun: vi.fn(),
  logBulkAddAction: vi.fn(),
}));

// chrome mocks
const runtimeSendMessage = vi.fn();

globalThis.chrome = {
  runtime: {
    sendMessage: runtimeSendMessage,
    getURL: (p: string) => p,
    onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  tabs: { sendMessage: vi.fn().mockResolvedValue({ success: false }) },
  storage: { local: { get: vi.fn(), set: vi.fn(), remove: vi.fn() } },
} as any;

type Route = [RegExp, (msg: any) => any];
let routes: Route[] = [];
function route(pattern: RegExp, respond: (msg: any) => any) {
  routes.push([pattern, respond]);
}

const schedulerEndpoints = () =>
  runtimeSendMessage.mock.calls.map((c) => c[0].endpoint).filter(Boolean);

/** Committed user searches — strategy 1 (`q=`) fires exactly once per search cycle. */
const userSearchCalls = () => schedulerEndpoints().filter((e) => /^\/api\/v1\/users\?q=/.test(e));
/** Membership reads, e.g. `/api/v1/users/u2/groups`. */
const userGroupsCalls = () =>
  schedulerEndpoints().filter((e) => /^\/api\/v1\/users\/[^/?]+\/groups/.test(e));
/** App-assignment reads issued by `useComparisonApps` (two per compared-user change). */
const userAppsCalls = () => schedulerEndpoints().filter((e) => e.startsWith('/api/v1/apps'));

// fixtures — obviously fake ids/logins only
const ADA = {
  id: 'u1',
  status: 'ACTIVE',
  created: '2020-01-01T00:00:00.000Z',
  lastLogin: '2024-01-01T00:00:00.000Z',
  profile: {
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    login: 'ada@example.com',
    department: 'Engineering',
  },
};

const BOB = {
  id: 'u2',
  status: 'ACTIVE',
  profile: {
    firstName: 'Bob',
    lastName: 'Compared',
    email: 'bob@example.com',
    login: 'bob@example.com',
  },
};

const gEngineering = { id: 'g1', type: 'OKTA_GROUP', profile: { name: 'Engineering' } };
const gDesign = { id: 'g2', type: 'OKTA_GROUP', profile: { name: 'Design' } };

beforeEach(() => {
  vi.clearAllMocks();
  routes = [];
  userContext.current = {
    userInfo: { userId: 'u1', userName: 'Ada Lovelace', userStatus: 'ACTIVE' },
    isLoading: false,
    oktaOrigin: null,
  };

  route(/^\/api\/v1\/users\?/, () => ({ success: true, data: [BOB, ADA] }));
  route(/^\/api\/v1\/users\/u1$/, () => ({ success: true, data: ADA }));
  route(/^\/api\/v1\/users\/u1\/groups/, () => ({ success: true, data: [gEngineering] }));
  route(/^\/api\/v1\/users\/u2\/groups/, () => ({ success: true, data: [gEngineering, gDesign] }));
  route(/^\/api\/v1\/groups\/rules/, () => ({ success: true, data: [] }));
  route(/^\/api\/v1\/apps/, () => ({ success: true, data: [], headers: {} }));

  runtimeSendMessage.mockImplementation(async (msg: any) => {
    if (msg.action !== 'scheduleApiRequest') return { success: false };
    for (let i = routes.length - 1; i >= 0; i--) {
      const [pattern, respond] = routes[i];
      if (pattern.test(msg.endpoint)) return respond(msg);
    }
    return { success: false, error: `unrouted endpoint: ${msg.endpoint}` };
  });
});

// helpers

/**
 * The Users tab's own search box: the field named *Search users* in the search
 * rung's strip. The tab search and the comparison search carry the same
 * placeholder and both stay mounted at once, so the query is scoped to the strip.
 * The search rung is `hidden` while a user is open, so the query reaches into it.
 */
const tabSearchInput = () =>
  within(screen.getByTestId('users-list-action-bar')).getByRole('textbox', {
    name: 'Search users',
    hidden: true,
  });
/** The comparison surface's search box — the one inside the pushed view. */
const compareSearchInput = () => compareView().getByPlaceholderText('Search users...');

/**
 * Queries scoped to the pushed comparison. Scoping is mandatory, not tidiness: the
 * browse body is hidden with a Tailwind class, and jsdom loads no stylesheet, so the
 * profile card's own tablist still answers `screen.getByRole` while a view is pushed.
 * (That it does is itself proof the body stayed mounted.)
 */
const compareView = () => within(screen.getByTestId('user-comparison-view'));

/**
 * Loads Ada into the tab by searching for her and picking the result. A locator,
 * not an assertion.
 *
 * Not `selectedUserId`: the deep-link case below needs a selection that did *not*
 * arrive as a deep link, so it can then observe one arriving.
 */
async function selectAda(uev: ReturnType<typeof userEvent.setup>) {
  await uev.type(tabSearchInput(), 'ada');
  // Retargeted, not relaxed: the result row's whole-card click target is now a
  // `StretchedButton` overlay rather than `ListRow as="button"` (a row holding a
  // checkbox cannot also be a button — axe's `nested-interactive`). The overlay
  // carries one label for every row and names *this* row through its accessible
  // description, so that pair is what identifies Ada's row. The name text node
  // itself is no longer the control; jsdom does no hit-testing, so clicking it
  // would land on nothing.
  await uev.click(
    await screen.findByRole(
      'button',
      { name: 'View user details', description: 'Ada Lovelace' },
      { timeout: 3000 },
    ),
  );
  await screen.findByRole('heading', { name: 'Ada Lovelace' });
}

/** Pushes the comparison view and returns the Compare button that triggered it. */
async function pushCompare(uev: ReturnType<typeof userEvent.setup>) {
  const trigger = screen.getByRole('button', { name: /Compare/ });
  await uev.click(trigger);
  await address().findByRole('button', { name: 'Ada Lovelace' });
  return trigger;
}

/** Drives the comparison's search phase and picks Bob. The debounce is 600ms. */
async function chooseComparedUser(uev: ReturnType<typeof userEvent.setup>) {
  await uev.type(compareSearchInput(), 'bob');
  // Same retarget as `selectAda`, with this host's own label: the comparison
  // phase's rows say what activating one does here.
  await uev.click(
    await screen.findByRole(
      'button',
      { name: 'Compare with this user', description: 'Bob Compared' },
      { timeout: 3000 },
    ),
  );
  await waitFor(() =>
    expect(screen.queryByText('Crunching memberships and assignments…')).not.toBeInTheDocument(),
  );
}

async function renderWithAda(uev: ReturnType<typeof userEvent.setup>, props: any = {}) {
  const result = render(<UsersTab targetTabId={1} {...props} />);
  await selectAda(uev);
  return result;
}

describe('UsersTab sub-navigation', () => {
  it('pushes the comparison view and swaps the single header in place', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);

    // Selecting a user pushes the detail rung, so the header already names them
    // and already offers a way back — to the search results, not to a user.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ada Lovelace');
    expect(backToSearch()).toBeInTheDocument();
    expect(queryBackToUser()).not.toBeInTheDocument();

    await pushCompare(uev);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Compare users');
    // Still exactly one PageHeader — its contents swapped, it did not remount.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    // A view, not a dialog: nothing overlays the tab.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('swaps the visibility class wholesale and keeps the tab body container', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);

    const view = screen.getByTestId('user-comparison-view');
    const detail = screen.getByTestId('user-detail-view');

    // Three regions — search, detail, comparison — laid out by the page rather
    // than portalled over it, so all three are siblings inside the tab's own
    // content container. Siblinghood is the contract, asserted below; the
    // container's classes are not pinned.
    expect(detail.parentElement).toBe(view.parentElement);
    expect(detail).toContainElement(screen.getByRole('button', { name: /Compare/ }));

    // A region away carries `hidden` and NOTHING else. The class has to be swapped
    // wholesale: `hidden` alongside a layout class does not out-specify it.
    expect(detail.className).toBe('space-y-(--sp-rung) focus:outline-none');
    expect(view.className).toBe('hidden');

    await pushCompare(uev);

    expect(detail.className).toBe('hidden');
    expect(view.className).toBe('space-y-(--sp-rung) focus:outline-none');
  });

  it('renders a breadcrumb trail back to the profile', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);
    await pushCompare(uev);

    const trail = screen.getByRole('navigation', { name: 'Address' });
    expect(trail).toHaveTextContent('Users');
    expect(backToUser()).toBeInTheDocument();
    expect(address().getByText('Compare users')).toHaveAttribute('aria-current', 'page');

    await uev.click(backToSearch());
    expect(queryBackToUser()).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('User Search');
  });

  it('titles the pushed view with the live selected user, not the push-time snapshot', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);
    await pushCompare(uev);

    expect(screen.getByText('Ada Lovelace vs. another user')).toBeInTheDocument();
  });

  it('hides the profile body without unmounting it, so its state survives', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);

    // The query that selected Ada is already in the box (`selectAda` typed it),
    // so nothing more is typed here — a second `type` would append to it. The
    // property under test is unchanged: whatever the box held before the push
    // still holds after the pop.
    expect(tabSearchInput()).toHaveValue('ada');
    const trigger = await pushCompare(uev);

    // The Compare button — and the whole profile card behind it — is still mounted,
    // inside the wrapper the tab swapped to `hidden`.
    expect(trigger).toBeInTheDocument();
    expect(trigger.closest('div.hidden')).not.toBeNull();

    await uev.click(backToUser());

    expect(screen.getByRole('heading', { name: 'Ada Lovelace' })).toBeInTheDocument();
    expect(tabSearchInput()).toHaveValue('ada');
    expect(screen.getByRole('button', { name: /Compare/ }).closest('div.hidden')).toBeNull();
  });

  it('does not let a debounce armed before a push fire after it and clear the user the push opened', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);

    // Arm the tab search's 600ms debounce, then navigate away before it fires —
    // `pushCompare` does not wait for it. Left ungated on `nav.isRoot`, the
    // debounce's `onSearchStart` fires after the push and clears `selectedUser`,
    // unmounting both the detail and comparison rungs out from under the reader.
    await uev.type(tabSearchInput(), 'ada');
    await pushCompare(uev);

    // Real-time wait past the debounce — forces the race deterministically
    // instead of leaving it to how loaded the machine happens to be.
    await new Promise((resolve) => setTimeout(resolve, 900));

    expect(screen.getByTestId('user-comparison-view')).toBeInTheDocument();
    expect(backToUser()).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Compare users');
  });

  it('moves focus into the pushed view and restores it to the Compare button on pop', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);

    const trigger = await pushCompare(uev);

    // useViewStack focuses the pushed view's first focusable child, which here is
    // the comparison's search box — the opposite of the dialog host, where Modal's
    // own effect claimed focus for its close button.
    expect(document.activeElement).toBe(compareSearchInput());

    await uev.click(backToUser());
    expect(document.activeElement).toBe(trigger);
  });

  it('does not trap focus: the pushed view is not a dialog and the body stays in the DOM', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);
    await pushCompare(uev);

    // No focus trap: the view sits in the page flow, so the surrounding chrome
    // stays reachable. Nothing here is aria-modal or inert.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.querySelector('[aria-modal]')).toBeNull();
    // The body is hidden under the pushed view, not removed.
    expect(screen.getByRole('button', { name: /Compare/, hidden: true })).toBeInTheDocument();
  });

  // -------------------------------------------------------------- quirk 1
  it('resets a finished comparison on pop, so re-entering starts pristine', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);
    await pushCompare(uev);
    await chooseComparedUser(uev);

    // In the comparison phase: the tab bar exists and the search box is gone.
    expect(compareView().getByRole('tablist')).toBeInTheDocument();
    await uev.click(compareView().getByRole('tab', { name: /^Groups/ }));
    expect(compareView().getByRole('tab', { name: /^Groups/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await uev.click(backToUser());

    // The reset effect is keyed on "a comparison is pushed", NOT on an unmount: the
    // host is still mounted, so this is the assertion that would go red if the
    // effect were still keyed on the vanished `isOpen`.
    expect(compareView().queryByRole('tablist')).not.toBeInTheDocument();

    await pushCompare(uev);

    expect(compareSearchInput()).toHaveValue('');
    expect(compareView().queryByText('Bob Compared')).not.toBeInTheDocument();
    expect(compareView().queryByRole('tablist')).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------- quirk 2
  it('issues ZERO requests while the comparison is mounted but popped', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);

    // Non-vacuous: the comparison really is mounted behind the hidden wrapper.
    expect(compareSearchInput()).toBeInTheDocument();
    expect(compareSearchInput().closest('div.hidden')).not.toBeNull();

    runtimeSendMessage.mockClear();
    await new Promise((r) => setTimeout(r, 1200));

    expect(runtimeSendMessage).not.toHaveBeenCalled();
  });

  it('suspends the comparison search while the tab is hidden, and re-arms it on return', async () => {
    const uev = userEvent.setup();
    const { rerender } = await renderWithAda(uev);
    await pushCompare(uev);

    await uev.type(compareSearchInput(), 'bob');
    await screen.findByText('Bob Compared', {}, { timeout: 3000 });

    // Hide the tab AND reconnect to a different Okta tab — the realistic background
    // trigger. `targetTabId` rebuilds `makeApiRequest`, which the debounce effect
    // depends on, so the effect genuinely re-runs here: without the gate it would
    // re-issue the standing query on behalf of a screen nobody is looking at. (The
    // tab stays mounted while hidden, and so does the pushed comparison.)
    runtimeSendMessage.mockClear();
    rerender(<UsersTab targetTabId={2} isActive={false} />);
    await new Promise((r) => setTimeout(r, 1200));
    expect(userSearchCalls()).toHaveLength(0);

    // Deferred, not dropped: showing the tab again re-runs the effect for the query
    // still in the box, now against the new tab.
    rerender(<UsersTab targetTabId={2} isActive />);
    await waitFor(() => expect(userSearchCalls()).toHaveLength(1), { timeout: 3000 });
    expect(runtimeSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: '/api/v1/users?q=bob&limit=20', tabId: 2 }),
    );
  });

  // -------------------------------------------------------------- quirk 3
  it('loads the compared user exactly once and is immune to nav-driven re-renders', async () => {
    const uev = userEvent.setup();
    const { rerender } = await renderWithAda(uev);
    await pushCompare(uev);
    await chooseComparedUser(uev);

    expect(userAppsCalls()).toHaveLength(2); // both users, one pass
    const groupsBefore = userGroupsCalls().length;

    // A pushed view re-renders on every parent render, unlike a dialog whose body
    // only rendered while open. `useOktaApi` rebuilds getUserApps/loadMemberships on
    // every render with no memo, so the `[comparedUser]`-only dep arrays in
    // useUserComparison and useComparisonApps are load-bearing: "correcting" them to
    // satisfy exhaustive-deps turns each of these renders into a fan-out.
    for (let i = 0; i < 3; i++) {
      rerender(<UsersTab targetTabId={1} currentGroupId={`g${i}`} />);
    }
    await new Promise((r) => setTimeout(r, 200));

    expect(userAppsCalls()).toHaveLength(2);
    expect(userGroupsCalls()).toHaveLength(groupsBefore);
  });

  // -------------------------------------------------------- deep link + guards
  it('pops back to the profile when a cross-tab deep-link arrives', async () => {
    const uev = userEvent.setup();
    const onUserSelected = vi.fn();
    const { rerender } = render(<UsersTab targetTabId={1} onUserSelected={onUserSelected} />);
    await selectAda(uev);
    await pushCompare(uev);

    // The deep-link contract targets a profile, so the pushed view has to go —
    // otherwise the body it loads into is hidden behind the comparison.
    rerender(<UsersTab targetTabId={1} selectedUserId="u1" onUserSelected={onUserSelected} />);

    await waitFor(() => expect(queryBackToUser()).not.toBeInTheDocument());
    // The deep link targets a profile, so it lands on that user's detail rung —
    // named in the header. Awaited, not asserted synchronously: the `waitFor`
    // above is satisfied the instant `resetNav()` pops the comparison, before
    // `loadUserById` has resolved.
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ada Lovelace'),
    );
    expect(screen.getByRole('button', { name: /Compare/ }).closest('div.hidden')).toBeNull();
  });

  it('lands a deep link on the pane it names, once the user has loaded', async () => {
    const onUserSelected = vi.fn();
    render(
      <UsersTab
        targetTabId={1}
        selectedUserId="u1"
        selectedUserDestination={{ pane: 'apps' }}
        onUserSelected={onUserSelected}
      />,
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ada Lovelace'),
    );
    expect(screen.getByRole('tab', { name: /Apps/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('arrives with a forwarded group check open above the panes', async () => {
    render(
      <UsersTab
        targetTabId={1}
        selectedUserId="u1"
        selectedUserDestination={{
          check: { kind: 'group', id: 'g2', name: 'Design', groupType: 'OKTA_GROUP' },
        }}
        onUserSelected={vi.fn()}
      />,
    );

    expect(await screen.findByText('Check group: Design')).toBeInTheDocument();
  });

  it('resolves a forwarded rule check from the inventory by id', async () => {
    route(/^\/api\/v1\/groups\/rules/, () => ({
      success: true,
      data: [
        {
          id: '0prFAKE1',
          name: 'Design — All',
          status: 'ACTIVE',
          conditions: { expression: { value: 'user.department == "Design"' } },
          actions: { assignUserToGroups: { groupIds: ['g2'] } },
        },
      ],
    }));
    render(
      <UsersTab
        targetTabId={1}
        selectedUserId="u1"
        selectedUserDestination={{ check: { kind: 'rule', id: '0prFAKE1' } }}
        onUserSelected={vi.fn()}
      />,
    );

    expect(await screen.findByText('Check rule: Design — All')).toBeInTheDocument();
  });

  it('drops a forwarded rule check the inventory does not hold, rather than guessing', async () => {
    render(
      <UsersTab
        targetTabId={1}
        selectedUserId="u1"
        selectedUserDestination={{ check: { kind: 'rule', id: '0prFAKEgone' } }}
        onUserSelected={vi.fn()}
      />,
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ada Lovelace'),
    );
    expect(screen.queryByText(/^Check rule:/)).not.toBeInTheDocument();
  });

  it('arrives at a comparison with the forwarded second user already chosen', async () => {
    route(/^\/api\/v1\/users\/u2$/, () => ({
      success: true,
      data: { ...BOB, created: '2021-01-01T00:00:00.000Z' },
    }));
    render(
      <UsersTab
        targetTabId={1}
        selectedUserId="u1"
        selectedUserDestination={{ compareWith: 'u2' }}
        onUserSelected={vi.fn()}
      />,
    );

    await address().findByRole('button', { name: 'Ada Lovelace' });
    await waitFor(() => expect(schedulerEndpoints()).toContain('/api/v1/users/u2'));
    // Bob's memberships load because he was selected, not searched for: no
    // search request was spent on the comparison side.
    await waitFor(() => expect(userGroupsCalls().some((e) => e.includes('/users/u2/'))).toBe(true));
    expect(userSearchCalls()).toHaveLength(0);
  });

  it('opens a plain deep link on Groups, as it always has', async () => {
    render(<UsersTab targetTabId={1} selectedUserId="u1" onUserSelected={vi.fn()} />);

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ada Lovelace'),
    );
    expect(screen.getByRole('tab', { name: /Groups/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('loads the user a restored rung names, when the panel’s Back brings it back over another', async () => {
    const uev = userEvent.setup();
    // Stands in for the panel's history: it keeps the published rung's `restore`.
    let remembered: (() => void) | undefined;
    const Remember = () => {
      const published = usePanelAddress();
      return (
        <button type="button" onClick={() => (remembered = published?.restore)}>
          Remember
        </button>
      );
    };
    render(
      <>
        <Remember />
        <UsersTab targetTabId={1} />
      </>,
    );
    await selectAda(uev);
    await uev.click(screen.getByRole('button', { name: 'Remember' }));

    // Back to the search, and on to Bob.
    await uev.click(backToSearch());
    await uev.click(
      await screen.findByRole(
        'button',
        { name: 'View user details', description: 'Bob Compared' },
        { timeout: 3000 },
      ),
    );
    await screen.findByRole('heading', { name: 'Bob Compared' });

    // Back puts Ada's rung back; the tab loads Ada rather than leaving Bob under her name.
    act(() => remembered?.());
    await screen.findByRole('heading', { name: 'Ada Lovelace' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ada Lovelace');
    expect(schedulerEndpoints()).toContain('/api/v1/users/u1');
  });

  it('pops the stack when the selection is cleared, so no view outlives its host', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);
    await pushCompare(uev);

    // Defensive: clearing the selection unmounts the comparison's host, and a pushed
    // view whose host has gone renders an empty screen under a back button. The
    // clear control lives in the hidden body so a mouse cannot reach it mid-push —
    // this pins the invariant, not a reachable click path.
    await uev.click(screen.getByRole('button', { name: 'Clear search', hidden: true }));

    expect(queryBackToUser()).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('User Search');
    expect(screen.queryByRole('heading', { name: 'Ada Lovelace' })).not.toBeInTheDocument();
  });

  // ------------------------------------------------ no fan-out on navigation
  /**
   * CHARACTERIZATION — these name no rung-internal DOM, only the requests a round
   * trip is allowed to make: **moving between rungs is free**. The memberships
   * walk is served from the entity cache and the apps walk belongs to the
   * comparison alone, so a round trip must add neither.
   */
  const adaGroupsCalls = () =>
    schedulerEndpoints().filter((e) => /^\/api\/v1\/users\/u1\/groups/.test(e));

  it('re-opens the same user from the search results without re-walking their memberships', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);

    // One walk for the load, and no app read at all — apps are the comparison's
    // business, and it has not been pushed.
    expect(adaGroupsCalls()).toHaveLength(1);
    expect(userAppsCalls()).toHaveLength(0);

    await uev.click(backToSearch());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('User Search');

    // Back down the same rung. The search itself is a request; re-selecting the
    // user is not, because the analysis is still cached under their id.
    await uev.type(tabSearchInput(), 'ada');
    await uev.click(
      await screen.findByRole(
        'button',
        { name: 'View user details', description: 'Ada Lovelace' },
        { timeout: 3000 },
      ),
    );
    await address().findByRole('button', { name: 'Users' });

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ada Lovelace');
    expect(adaGroupsCalls()).toHaveLength(1);
    expect(userAppsCalls()).toHaveLength(0);
  });

  it('pops back from a finished comparison without re-walking the anchor user', async () => {
    const uev = userEvent.setup();
    await renderWithAda(uev);
    await pushCompare(uev);
    await chooseComparedUser(uev);

    const groupsBefore = adaGroupsCalls().length;
    const appsBefore = userAppsCalls().length;

    await uev.click(backToUser());
    // Back on the profile rung: the user is the page, no longer a crumb.
    await waitFor(() =>
      expect(address().getByText('Ada Lovelace')).toHaveAttribute('aria-current', 'page'),
    );
    // Long enough for a reset-driven effect to re-fire if one were going to.
    await new Promise((r) => setTimeout(r, 700));

    // Popping resets the comparison (quirk 1) — that reset must cost nothing.
    expect(adaGroupsCalls()).toHaveLength(groupsBefore);
    expect(userAppsCalls()).toHaveLength(appsBefore);
  });
});

describe('UsersTab report rung', () => {
  const REPORT = 'Refused or locked out today';
  const VERB = { name: 'View refusals and lockouts' };
  const READ = { name: 'Read today’s refusals and lockouts' };
  /** The report rung's container; mounted only while the report is in the stack. */
  const reportView = () => screen.getByTestId('users-report-view');
  const queryReportView = () => screen.queryByTestId('users-report-view');
  /** The search rung's strip, which carries the search box and the report's verb. */
  const strip = () => within(screen.getByTestId('users-list-action-bar'));
  /** System Log reads: the report's, made only when its read is pressed. */
  const logReads = () => schedulerEndpoints().filter((e) => e.startsWith('/api/v1/logs'));

  it('pushes the report rung from the search strip, and the crumb back keeps the query', async () => {
    const uev = userEvent.setup();
    render(<UsersTab targetTabId={1} />);
    expect(queryReportView()).not.toBeInTheDocument();

    await uev.type(tabSearchInput(), 'ada');
    await screen.findByRole(
      'button',
      { name: 'View user details', description: 'Ada Lovelace' },
      { timeout: 3000 },
    );
    const searchesBefore = userSearchCalls().length;

    const verb = strip().getByRole('button', VERB);
    await uev.click(verb);

    // The report is the page now: the header names it, the address bar's trail
    // ends on it, and focus has moved into it. Its read is offered, not made.
    expect(reportView()).toBeVisible();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(REPORT);
    expect(address().getByText(REPORT)).toHaveAttribute('aria-current', 'page');
    expect(reportView()).toContainElement(document.activeElement as HTMLElement);
    expect(within(reportView()).getByRole('button', READ)).toBeInTheDocument();
    expect(logReads()).toHaveLength(0);

    await uev.click(backToSearch());

    // Back on the search, as it was left: the query, its results, no fresh search.
    // The report is gone with its rung — a read is kept only while it is open — and
    // focus is back on the verb that opened it.
    expect(queryReportView()).not.toBeInTheDocument();
    expect(verb).toHaveFocus();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('User Search');
    expect(tabSearchInput()).toHaveValue('ada');
    expect(
      screen.getByRole('button', { name: 'View user details', description: 'Ada Lovelace' }),
    ).toBeInTheDocument();
    expect(userSearchCalls()).toHaveLength(searchesBefore);
  });

  it('lands a request from Home on the report rung, one level deep, and clears it once', async () => {
    const uev = userEvent.setup();
    const onReportOpened = vi.fn();
    const { rerender } = render(<UsersTab targetTabId={1} onReportOpened={onReportOpened} />);
    await selectAda(uev);

    rerender(<UsersTab targetTabId={1} report="sign-in-trouble" onReportOpened={onReportOpened} />);

    await waitFor(() => expect(reportView()).toBeVisible());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(REPORT);
    // Popped to the search first, so the user who was open is not a crumb under it.
    expect(queryBackToUser()).not.toBeInTheDocument();
    expect(backToSearch()).toBeInTheDocument();
    expect(reportView()).toContainElement(document.activeElement as HTMLElement);
    // It lands on the report's read, never past it.
    expect(within(reportView()).getByRole('button', READ)).toBeInTheDocument();
    expect(logReads()).toHaveLength(0);
    expect(onReportOpened).toHaveBeenCalledTimes(1);

    // The request is spent: the parent clearing it moves nothing.
    rerender(<UsersTab targetTabId={1} report={null} onReportOpened={onReportOpened} />);
    expect(reportView()).toBeVisible();
    expect(onReportOpened).toHaveBeenCalledTimes(1);
  });
});
