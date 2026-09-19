/**
 * CHARACTERIZATION TESTS for the Users tab's **detail rung**.
 *
 * Each block isolates *where* the rung puts things in a single helper at its top,
 * so a layout move edits that helper rather than every assertion under it.
 * Assertions pinning behavior nobody has endorsed carry a `CHARACTERIZATION:` note.
 *
 * Harness: no MSW, and nothing for it to intercept — the side panel never calls
 * `fetch`; requests go side panel → background scheduler → content script.
 * Stubbing `chrome.runtime.sendMessage` with a regex→responder route table keeps
 * the real `useOktaApi` → scheduler stack live and makes scheduler traffic
 * countable, which is how the one-call-per-row rule is stated as an assertion.
 *
 * Every query is scoped to `within(screen.getByTestId('user-detail-view'))`:
 * jsdom loads no stylesheet, so a subtree hidden by a Tailwind class still answers
 * `screen.getByRole`, and this tab keeps three regions mounted at once.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UsersTab from './UsersTab';
import { membershipSourceLine, sourceLineLabel } from '../../shared/membership/sourceLine';
import type { GroupMembership, OktaGroup, OktaUser } from '../../shared/types';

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
// real extension storage. With no org snapshot seeded, the classifier's rule
// inventory falls through to the `/api/v1/groups/rules` listing the route table
// below serves.
vi.mock('../../shared/rulesCache', () => ({
  RulesCache: { get: vi.fn().mockResolvedValue(null), set: vi.fn() },
}));

// addUserToGroup logs an undo action on success; not under test here.
vi.mock('../../shared/undoManager', () => ({
  logAction: vi.fn(),
  logBulkRemoveAction: vi.fn(),
  logBulkAddAction: vi.fn(),
}));

// chrome mocks — last matching route wins, so a test can override a default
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

const schedulerEndpoints = (): string[] =>
  runtimeSendMessage.mock.calls.map((c) => c[0].endpoint).filter(Boolean);

/** The per-membership proof read — one request per press, never more. */
const proofCalls = () =>
  schedulerEndpoints().filter((e) =>
    /^\/api\/v1\/groups\/[^/]+\/users\/[^/]+\/group-rules$/.test(e),
  );

/** Lifecycle writes, e.g. `/api/v1/users/00uFAKEada000001/lifecycle/suspend`. */
const lifecycleCalls = () => schedulerEndpoints().filter((e) => e.includes('/lifecycle/'));

// fixtures — obviously fake ids only
const ADA_ID = '00uFAKEada000001';

const ada = (over: Record<string, any> = {}): Record<string, any> => {
  const { profile, ...rest } = over;
  return {
    id: ADA_ID,
    status: 'ACTIVE',
    created: '2020-01-01T00:00:00.000Z',
    lastLogin: '2024-01-01T00:00:00.000Z',
    ...rest,
    profile: {
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      login: 'ada@example.com',
      department: 'Engineering',
      ...(profile ?? {}),
    },
  };
};

/** Fed by an ACTIVE rule whose condition this user provably satisfies. */
const gRuleFed: OktaGroup = {
  id: '00gFAKEgroup0001',
  type: 'OKTA_GROUP',
  profile: { name: 'Engineering Staff', description: 'Eng team' },
};
/** No rule targets it — a manual add. */
const gDirect: OktaGroup = {
  id: '00gFAKEgroup0002',
  type: 'OKTA_GROUP',
  profile: { name: 'Ops Handbook' },
};
/** App-mastered: the application manages its own members, no group rule involved. */
const gAppMastered: OktaGroup = {
  id: '00gFAKEgroup0003',
  type: 'APP_GROUP',
  profile: { name: 'Salesforce Users' },
};

const RULE = {
  id: '0prFAKErule00001',
  name: 'Engineering auto-assign',
  status: 'ACTIVE' as const,
  groupIds: [gRuleFed.id],
  conditions: {
    expression: { value: 'user.department == "Engineering"', type: 'urn:okta:expression:1.0' },
  },
};

/** `RULE` as Okta returns it, for the rules listing the panel formats in-panel. */
const RAW_RULE = {
  id: RULE.id,
  name: RULE.name,
  status: RULE.status,
  type: 'group_rule',
  created: '2026-01-01T00:00:00.000Z',
  lastUpdated: '2026-01-01T00:00:00.000Z',
  conditions: RULE.conditions,
  actions: { assignUserToGroups: { groupIds: [gRuleFed.id] } },
};

/**
 * A membership shaped exactly as the real pipeline produces it, so the expected
 * prose can be **derived** from `membershipSourceLine` rather than hard-coded.
 */
const classified = (group: OktaGroup, over: Partial<GroupMembership> = {}): GroupMembership => ({
  group,
  membershipType: 'DIRECT',
  rules: [],
  attribution: 'exact',
  ...over,
});

/** Everything on the detail rung. Scoping is mandatory — see the file header. */
const detail = () => within(screen.getByTestId('user-detail-view'));

/**
 * Settle on Ada's detail rung, through the masthead's handoff offer. The tab
 * never auto-fetches; it is asked. A locator, not an assertion.
 */
async function loadDetectedUser(): Promise<void> {
  await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });
}

/**
 * The membership row for one group: the nearest ancestor of that group's heading
 * still containing exactly one group heading. Structural rather than
 * class-based, so it holds for any layout nesting one group heading per row.
 */
function rowFor(groupName: string): HTMLElement {
  const scope = screen.getByTestId('user-detail-view');
  const headings = () => within(scope).getAllByRole('heading', { level: 4 });
  expect(headings().length).toBeGreaterThan(1); // otherwise the walk cannot terminate
  let el: HTMLElement = within(scope).getByRole('heading', { level: 4, name: groupName });
  while (
    el.parentElement &&
    el.parentElement !== scope &&
    within(el.parentElement).getAllByRole('heading', { level: 4 }).length === 1
  ) {
    el = el.parentElement;
  }
  return el;
}

/**
 * The caption + detail one row shows for how the membership was granted, read
 * back as the single sentence `sourceLineLabel` composes.
 */
function sourceSentence(caption: string): string {
  const captionEl = detail().getByText(caption);
  return (captionEl.parentElement?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

beforeEach(() => {
  vi.clearAllMocks();
  routes = [];
  userContext.current = {
    userInfo: { userId: ADA_ID, userName: 'Ada Lovelace', userStatus: 'ACTIVE' },
    isLoading: false,
    oktaOrigin: null,
  };

  route(/^\/api\/v1\/users\?/, () => ({ success: true, data: [] }));
  route(new RegExp(`^/api/v1/users/${ADA_ID}$`), () => ({ success: true, data: ada() }));
  route(new RegExp(`^/api/v1/users/${ADA_ID}/groups`), () => ({ success: true, data: [] }));
  // The org rule inventory the classifier reads: one ACTIVE rule feeding
  // `gRuleFed`, served raw from the listing the panel formats in-panel.
  route(/^\/api\/v1\/groups\/rules/, () => ({ success: true, data: [RAW_RULE] }));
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

// 1. Every membership states its source, in the shared wording: each
//    classification reaches the reader as the sentence `membershipSourceLine`
//    composes for it. "It says something" is the load-bearing half — UNKNOWN,
//    app-mastered and rule-managed-but-unattributed can all render as blank space.
describe('detail rung: memberships render with their source line', () => {
  it('words a rule-attributed, a direct and an app-mastered membership as `membershipSourceLine` does', async () => {
    route(new RegExp(`^/api/v1/users/${ADA_ID}/groups`), () => ({
      success: true,
      data: [gRuleFed, gDirect, gAppMastered],
    }));

    render(<UsersTab targetTabId={1} selectedUserId={ADA_ID} />);
    await loadDetectedUser();
    await detail().findByRole('heading', { level: 4, name: 'Engineering Staff' });

    // The classifier's own answers, as the pipeline produces them: a rule whose
    // condition provably matches (`exact`, rules named), an untargeted group
    // (DIRECT), and an APP_GROUP (RULE_BASED with no rule to name).
    const ruleFed = membershipSourceLine(
      classified(gRuleFed, { membershipType: 'RULE_BASED', rules: [RULE] }),
    );
    const direct = membershipSourceLine(classified(gDirect));
    const appMastered = membershipSourceLine(
      classified(gAppMastered, { membershipType: 'RULE_BASED' }),
    );

    expect(sourceSentence(ruleFed.caption)).toBe(sourceLineLabel(ruleFed));
    expect(sourceSentence(direct.caption)).toBe(sourceLineLabel(direct));
    expect(sourceSentence(appMastered.caption)).toBe(sourceLineLabel(appMastered));

    // Each sentence belongs to its own row, not to whichever row rendered first.
    expect(within(rowFor('Engineering Staff')).getByText(ruleFed.caption)).toBeInTheDocument();
    expect(within(rowFor('Ops Handbook')).getByText(direct.caption)).toBeInTheDocument();
    expect(within(rowFor('Salesforce Users')).getByText(appMastered.caption)).toBeInTheDocument();
  });

  it('says an UNKNOWN membership was never classified rather than showing nothing', async () => {
    // The only way to reach UNKNOWN from this surface: the rule inventory could
    // not be obtained, so nothing may be concluded about any group.
    route(/^\/api\/v1\/groups\/rules/, () => ({ success: false, error: 'rules unavailable' }));
    route(new RegExp(`^/api/v1/users/${ADA_ID}/groups`), () => ({
      success: true,
      data: [gRuleFed],
    }));

    render(<UsersTab targetTabId={1} selectedUserId={ADA_ID} />);
    await loadDetectedUser();
    await detail().findByRole('heading', { level: 4, name: 'Engineering Staff' });

    const unknown = membershipSourceLine(
      classified(gRuleFed, { membershipType: 'UNKNOWN', attribution: 'ambiguous' }),
    );
    expect(sourceSentence(unknown.caption)).toBe(sourceLineLabel(unknown));
    // CHARACTERIZATION: a failed rules fetch degrades the answer but is never
    // reported as a load failure — no banner carries the underlying error, and
    // nothing on the rung claims the user was added by hand.
    expect(screen.queryByText('rules unavailable')).not.toBeInTheDocument();
    expect(detail().queryByText('Added directly')).not.toBeInTheDocument();
  });
});

// 2. Lifecycle gating is driven by the user's Okta status. Which verbs a status
//    offers, and that every verb confirms before it acts, are the contract;
//    where the buttons sit is captured in the two helpers below.
describe('detail rung: lifecycle verbs are gated by status', () => {
  /** The full vocabulary; a status is characterized by which subset it offers. */
  const ALL_VERBS = ['Suspend user', 'Unsuspend user', 'Reset password'] as const;

  /** Which verbs the rung currently offers, in vocabulary order. */
  const offeredVerbs = () =>
    ALL_VERBS.filter((name) => detail().queryByRole('button', { name }) !== null);

  /**
   * The ONE place this block knows where the account-state verbs live: the
   * action strip's disclosure tier, behind **More**. Opening it is navigation —
   * nothing is issued, which the `lifecycleCalls()` assertions prove.
   */
  async function openManageBand(uev: ReturnType<typeof userEvent.setup>) {
    await uev.click(detail().getByRole('button', { name: 'More' }));
  }

  async function renderWithStatus(
    uev: ReturnType<typeof userEvent.setup>,
    status: OktaUser['status'],
  ) {
    userContext.current = {
      userInfo: { userId: ADA_ID, userName: 'Ada Lovelace', userStatus: status },
      isLoading: false,
      oktaOrigin: null,
    };
    route(new RegExp(`^/api/v1/users/${ADA_ID}$`), () => ({
      success: true,
      data: ada({ status }),
    }));
    render(<UsersTab targetTabId={1} selectedUserId={ADA_ID} />);
    await loadDetectedUser();
    await openManageBand(uev);
  }

  it('offers suspend and reset-password — and not unsuspend — for an ACTIVE user', async () => {
    const uev = userEvent.setup();
    await renderWithStatus(uev, 'ACTIVE');

    expect(offeredVerbs()).toEqual(['Suspend user', 'Reset password']);
  });

  it('offers unsuspend only for a SUSPENDED user', async () => {
    const uev = userEvent.setup();
    await renderWithStatus(uev, 'SUSPENDED');

    // CHARACTERIZATION: reset-password is withheld from a suspended user, who
    // cannot sign in to use it. Nobody has endorsed that as a rule — it is what
    // the status gate does today, and the rework must not change it silently.
    expect(offeredVerbs()).toEqual(['Unsuspend user']);
  });

  it('offers nothing for a DEPROVISIONED user, and says so instead of rendering an empty card', async () => {
    const uev = userEvent.setup();
    await renderWithStatus(uev, 'DEPROVISIONED');

    expect(offeredVerbs()).toEqual([]);
    expect(
      detail().getByText('No lifecycle actions are available for deprovisioned users.'),
    ).toBeInTheDocument();
  });

  it.each([
    {
      status: 'ACTIVE' as const,
      verb: 'Suspend user',
      dialogTitle: 'Suspend User',
      confirm: 'Suspend',
      endpoint: `/api/v1/users/${ADA_ID}/lifecycle/suspend`,
    },
    {
      status: 'ACTIVE' as const,
      verb: 'Reset password',
      dialogTitle: 'Reset Password',
      confirm: 'Send Reset Email',
      endpoint: `/api/v1/users/${ADA_ID}/lifecycle/reset_password?sendEmail=true`,
    },
    {
      status: 'SUSPENDED' as const,
      verb: 'Unsuspend user',
      dialogTitle: 'Unsuspend User',
      confirm: 'Unsuspend',
      endpoint: `/api/v1/users/${ADA_ID}/lifecycle/unsuspend`,
    },
  ])('confirms before acting: $verb', async ({ status, verb, dialogTitle, confirm, endpoint }) => {
    const uev = userEvent.setup();
    route(/\/lifecycle\//, () => ({ success: true }));
    await renderWithStatus(uev, status);

    await uev.click(detail().getByRole('button', { name: verb }));

    // Armed, not fired: a dialog stands between the verb and Okta.
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: dialogTitle })).toBeInTheDocument();
    expect(lifecycleCalls()).toEqual([]);

    await uev.click(within(dialog).getByRole('button', { name: confirm }));

    await waitFor(() => expect(lifecycleCalls()).toEqual([endpoint]));
  });

  it('cancelling the confirm dialog issues nothing at all', async () => {
    const uev = userEvent.setup();
    route(/\/lifecycle\//, () => ({ success: true }));
    await renderWithStatus(uev, 'ACTIVE');

    await uev.click(detail().getByRole('button', { name: 'Suspend user' }));
    await uev.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(lifecycleCalls()).toEqual([]);
    // Cancelling arms nothing, consumes nothing, and does not collapse the band.
    expect(offeredVerbs()).toEqual(['Suspend user', 'Reset password']);
  });
});

// 2b. The one Reset password verb forks into four operations inside its confirm.
//     What matters here is that the fork is real — each mode issues a different
//     request — and that the two destructive ones cannot fire without a value.
//     `lifecycleCalls()` deliberately does not see the direct set, which is a
//     `POST /api/v1/users/{id}`, so this block counts writes itself.
describe('detail rung: the four password modes', () => {
  /**
   * Every write the password modes can produce, in the order they were issued.
   *
   * Filtered on `POST`, not on the path: the direct set and the rung's own
   * user-detail read share the endpoint `/api/v1/users/{id}` and differ only by
   * method, so a path filter would count the page load as a password write.
   */
  const passwordWrites = () =>
    runtimeSendMessage.mock.calls
      .map((c: any) => c[0])
      .filter(
        (m: any) =>
          m?.method === 'POST' &&
          (m?.endpoint === `/api/v1/users/${ADA_ID}` ||
            String(m?.endpoint ?? '').includes('password')),
      );

  async function openConfirm(uev: ReturnType<typeof userEvent.setup>) {
    render(<UsersTab targetTabId={1} selectedUserId={ADA_ID} />);
    await loadDetectedUser();
    await uev.click(detail().getByRole('button', { name: 'More' }));
    await uev.click(detail().getByRole('button', { name: 'Reset password' }));
    return screen.getByRole('dialog');
  }

  /** Choose a mode by its visible label in the confirm's picker. */
  async function chooseMode(
    uev: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
    label: string,
  ) {
    await uev.selectOptions(
      within(dialog).getByRole('combobox', { name: 'What should happen' }),
      within(dialog).getByRole('option', { name: label }) as HTMLOptionElement,
    );
  }

  it('opens on the reset email, so the default costs nobody a password', async () => {
    const uev = userEvent.setup();
    const dialog = await openConfirm(uev);

    expect(within(dialog).getByRole('button', { name: 'Send Reset Email' })).toBeEnabled();
    // No field is on screen until a mode that needs one is chosen.
    expect(within(dialog).queryByLabelText('New password')).not.toBeInTheDocument();
  });

  it('will not set a password until one is supplied', async () => {
    const uev = userEvent.setup();
    const dialog = await openConfirm(uev);
    await chooseMode(uev, dialog, 'Set a password now');

    const confirm = within(dialog).getByRole('button', { name: 'Set Password' });
    expect(confirm).toBeDisabled();
    expect(passwordWrites()).toEqual([]);

    await uev.type(within(dialog).getByLabelText('New password'), 'FAKE-value-1');
    expect(confirm).toBeEnabled();
  });

  it('sets the password through the user endpoint, not a lifecycle call', async () => {
    const uev = userEvent.setup();
    const dialog = await openConfirm(uev);
    await chooseMode(uev, dialog, 'Set a password now');
    await uev.type(within(dialog).getByLabelText('New password'), 'FAKE-value-1');
    await uev.click(within(dialog).getByRole('button', { name: 'Set Password' }));

    await waitFor(() => expect(passwordWrites().length).toBeGreaterThan(0));
    expect(passwordWrites()[0]).toMatchObject({
      endpoint: `/api/v1/users/${ADA_ID}`,
      method: 'POST',
      body: { credentials: { password: { value: 'FAKE-value-1' } } },
    });
    expect(lifecycleCalls()).toEqual([]);
  });

  it('a one-time password sets, then expires — two writes, in that order', async () => {
    const uev = userEvent.setup();
    const dialog = await openConfirm(uev);
    await chooseMode(uev, dialog, 'Set a one-time password');
    await uev.type(within(dialog).getByLabelText('New password'), 'FAKE-value-2');
    await uev.click(within(dialog).getByRole('button', { name: 'Set One-Time Password' }));

    await waitFor(() => expect(passwordWrites().length).toBe(2));
    expect(passwordWrites().map((m: any) => m.endpoint)).toEqual([
      `/api/v1/users/${ADA_ID}`,
      `/api/v1/users/${ADA_ID}/lifecycle/expire_password`,
    ]);
  });

  it('shows a generated temporary password once, and asks for no value first', async () => {
    const uev = userEvent.setup();
    const dialog = await openConfirm(uev);
    await chooseMode(uev, dialog, 'Generate a temporary password');

    // Okta produces the value, so there is nothing to type and nothing to
    // disable the confirm over.
    expect(within(dialog).queryByLabelText('New password')).not.toBeInTheDocument();

    route(/expire_password_with_temp_password/, () => ({
      success: true,
      data: ada({ status: 'PASSWORD_EXPIRED', tempPassword: 'TempFAKE123' }),
    }));
    await uev.click(within(dialog).getByRole('button', { name: 'Generate Temporary Password' }));

    expect(await screen.findByText('TempFAKE123')).toBeInTheDocument();
  });

  it('drops a typed value when the mode changes', async () => {
    // Switching away and back is how a value gets left on screen; it must not
    // survive into a mode that would send it somewhere else.
    const uev = userEvent.setup();
    const dialog = await openConfirm(uev);
    await chooseMode(uev, dialog, 'Set a password now');
    await uev.type(within(dialog).getByLabelText('New password'), 'FAKE-value-3');

    await chooseMode(uev, dialog, 'Set a one-time password');

    expect(within(dialog).getByLabelText('New password')).toHaveValue('');
  });
});

// 3. The per-row proof is one call per row, per click. The whole point of the
//    affordance is its cost: a forty-group user is forty requests, so it may
//    never run on mount, never for a list, and never for a row nobody opened and
//    pressed. Counting scheduler endpoints is the only way to say that.
describe('detail rung: proving one membership costs exactly one request', () => {
  const proofEndpoint = (group: OktaGroup) =>
    `/api/v1/groups/${group.id}/users/${ADA_ID}/group-rules`;

  /**
   * The ONE place this block knows where the proof action lives: behind the
   * row's disclosure. Opening a row is navigation and must cost nothing, which
   * the `proofCalls()` assertions on either side of it keep proving.
   */
  async function openRow(uev: ReturnType<typeof userEvent.setup>, groupName: string) {
    await uev.click(
      within(rowFor(groupName)).getByRole('button', {
        name: `Show how ${groupName} was granted`,
      }),
    );
  }

  /** That row's proof action — `Ask Okta`, once the row is open. */
  const proofAction = (groupName: string) =>
    within(rowFor(groupName)).getByRole('button', { name: 'Ask Okta' });

  async function renderWithTwoGroups() {
    route(new RegExp(`^/api/v1/users/${ADA_ID}/groups`), () => ({
      success: true,
      data: [gRuleFed, gDirect],
    }));
    render(<UsersTab targetTabId={1} selectedUserId={ADA_ID} />);
    await loadDetectedUser();
    await detail().findByRole('heading', { level: 4, name: 'Engineering Staff' });
  }

  it('asks nothing on mount, then exactly once for the row that was pressed', async () => {
    const uev = userEvent.setup();
    route(/\/group-rules$/, () => ({ success: true, data: [] }));
    await renderWithTwoGroups();

    // The endpoint count is asserted first, so an auto-proving regression fails
    // as "it asked" rather than as "the button vanished" — and again after both
    // disclosures are open, since reading a row is not asking about it.
    expect(proofCalls()).toEqual([]);

    await openRow(uev, 'Engineering Staff');
    await openRow(uev, 'Ops Handbook');

    expect(proofCalls()).toEqual([]);
    expect(detail().getAllByRole('button', { name: 'Ask Okta' })).toHaveLength(2);

    await uev.click(proofAction('Engineering Staff'));

    // One row, one request — the other row is untouched.
    await waitFor(() => expect(proofCalls()).toEqual([proofEndpoint(gRuleFed)]));

    await uev.click(proofAction('Ops Handbook'));

    await waitFor(() =>
      expect(proofCalls()).toEqual([proofEndpoint(gRuleFed), proofEndpoint(gDirect)]),
    );
  });

  it("replaces that one row's deduction with Okta's answer, and leaves every other row hedged", async () => {
    const uev = userEvent.setup();
    route(/\/group-rules$/, () => ({
      success: true,
      data: [{ id: RULE.id, name: RULE.name }],
    }));
    await renderWithTwoGroups();

    const deduced = membershipSourceLine(
      classified(gRuleFed, { membershipType: 'RULE_BASED', rules: [RULE] }),
    );
    const proven = membershipSourceLine(
      classified(gRuleFed, {
        membershipType: 'RULE_BASED',
        rules: [RULE],
        provenance: { source: 'okta', rules: [{ id: RULE.id, name: RULE.name }] },
      }),
    );
    const otherRow = membershipSourceLine(classified(gDirect));

    await openRow(uev, 'Engineering Staff');
    await uev.click(proofAction('Engineering Staff'));

    expect(await detail().findByText(sourceLineLabel(proven))).toBeInTheDocument();
    // CHARACTERIZATION: Okta's answer is added *beside* the deduction, never over
    // it — the row keeps saying what the classifier worked out, then what Okta
    // says.
    expect(sourceSentence(deduced.caption)).toBe(sourceLineLabel(deduced));
    expect(sourceSentence(otherRow.caption)).toBe(sourceLineLabel(otherRow));
    // The row nobody pressed still only *offers* an answer — it did not acquire one.
    await openRow(uev, 'Ops Handbook');
    expect(proofAction('Ops Handbook')).toBeInTheDocument();
  });

  it('reports a failed proof as no answer rather than as an answer', async () => {
    const uev = userEvent.setup();
    route(/\/group-rules$/, () => ({ success: false, error: 'nope' }));
    await renderWithTwoGroups();

    await openRow(uev, 'Engineering Staff');
    await uev.click(proofAction('Engineering Staff'));

    expect(
      await detail().findByText(/Okta did not answer for this membership/),
    ).toBeInTheDocument();
    // One request, and the failure never becomes "Okta confirms: added directly".
    expect(proofCalls()).toEqual([proofEndpoint(gRuleFed)]);
    expect(detail().queryByText(/^Okta confirms/)).not.toBeInTheDocument();
    expect(screen.queryByText('nope')).not.toBeInTheDocument();
  });
});

// 4. The user's profile attributes are reachable from the rung: a named
//    attribute and its value are findable, and a filter narrows to it. Labels
//    are humanized, so `title` renders as `Title`.
describe('detail rung: profile attributes are reachable and filterable', () => {
  /**
   * The ONE place this block knows how the rung exposes the full attribute list:
   * the Profile pane. The tab's accessible name carries its count, so it is
   * matched by prefix rather than exactly.
   */
  async function openAttributeSurface(uev: ReturnType<typeof userEvent.setup>) {
    await uev.click(detail().getByRole('tab', { name: /^Profile/ }));
    return detail().getByLabelText('Filter attributes');
  }

  async function renderWithProfile() {
    route(new RegExp(`^/api/v1/users/${ADA_ID}$`), () => ({
      success: true,
      data: ada({ profile: { title: 'Countess of Lovelace' } }),
    }));
    render(<UsersTab targetTabId={1} selectedUserId={ADA_ID} />);
    await loadDetectedUser();
  }

  it('exposes a named attribute and its value', async () => {
    const uev = userEvent.setup();
    await renderWithProfile();
    await openAttributeSurface(uev);

    expect(detail().getByText('Title')).toBeInTheDocument();
    expect(detail().getByText('Countess of Lovelace')).toBeInTheDocument();
    expect(detail().getByText('Login')).toBeInTheDocument();
  });

  it('narrows the attribute list to a subset when filtered', async () => {
    const uev = userEvent.setup();
    await renderWithProfile();
    const filter = await openAttributeSurface(uev);

    await uev.type(filter, 'countess');

    // Matched on the value, not just the label — the filter reads both.
    expect(detail().getByText('Title')).toBeInTheDocument();
    expect(detail().getByText('Countess of Lovelace')).toBeInTheDocument();
    expect(detail().queryByText('Login')).not.toBeInTheDocument();

    await uev.clear(filter);
    await uev.type(filter, 'no-such-attribute');

    expect(detail().getByText('No attributes match')).toBeInTheDocument();
    expect(detail().queryByText('Title')).not.toBeInTheDocument();
  });
});

// 5. The rung's two qualification checks (ADR-0010). *Check rule* is offered
//    only once the inventory is available and asks Okta nothing; *Check
//    membership* fetches the group search and nothing else, and the answer sits at
//    rung level with its own Clear.
describe('detail rung: qualification checks', () => {
  it('offers Check rule only once the inventory is available, then answers without a request', async () => {
    const uev = userEvent.setup();
    render(<UsersTab targetTabId={1} selectedUserId={ADA_ID} />);
    await loadDetectedUser();

    const checkRule = await detail().findByRole('button', { name: 'Check rule' });
    const before = schedulerEndpoints().length;
    await uev.click(checkRule);
    await uev.click(await screen.findByRole('button', { name: /Engineering auto-assign/ }));

    expect(await detail().findByText('Qualifies')).toBeInTheDocument();
    expect(detail().getByText('Rule matches this user')).toBeInTheDocument();
    expect(schedulerEndpoints().length).toBe(before);

    await uev.click(detail().getByRole('button', { name: 'Clear' }));
    expect(detail().queryByText('Qualifies')).not.toBeInTheDocument();
  });

  it('Check membership fetches only the group search and reports the feeding rule', async () => {
    const uev = userEvent.setup();
    route(/^\/api\/v1\/groups\?q=/, () => ({ success: true, data: [gRuleFed] }));
    render(<UsersTab targetTabId={1} selectedUserId={ADA_ID} />);
    await loadDetectedUser();

    await uev.click(await detail().findByRole('button', { name: 'Check membership' }));
    const before = schedulerEndpoints().length;
    await uev.type(screen.getByPlaceholderText('Search groups...'), 'eng');
    await uev.click(await screen.findByText('Engineering Staff', { selector: 'div' }));

    expect(await detail().findByText(/An active rule qualifies this user/)).toBeInTheDocument();
    const fetched = schedulerEndpoints().slice(before);
    expect(fetched.every((e) => e.startsWith('/api/v1/groups?q='))).toBe(true);
    expect(fetched.length).toBeGreaterThan(0);
  });
});
