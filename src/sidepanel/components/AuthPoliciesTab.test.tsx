/**
 * Behavioral tests for the READ-ONLY Auth Policies tab.
 *
 * These drive the real `AuthPoliciesTab` (and its real `usePoliciesData` /
 * `PoliciesListPanel` / `PolicyCard` / `PolicyRulesList` children) against a stubbed
 * `useOktaApi`, pinning the contract that matters for this feature:
 *   - the policy list loads on arrival and renders,
 *   - the search box filters by name and description,
 *   - opening a policy pushes its rung, which fetches its rules exactly once (cached
 *     on a return visit) and never while the tab is hidden,
 *   - a failing rules fetch shows an inline danger state, not a crash,
 *   - an empty result carries the admin-role caveat, and
 *   - nothing anywhere offers a mutation affordance.
 *
 * `useOktaApi` is mocked at the module level, so both the tab's own slice and the
 * one `usePoliciesData` owns resolve to the same stable stub object (identities must
 * stay stable — the real facade is memoized and the tab's load effect depends on it).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OktaPolicyListItem, OktaPolicyRule } from '../../shared/schemas/okta';
import type { PolicyListResult } from '../hooks/useOktaApi/policyOperations';

const policies: OktaPolicyListItem[] = [
  {
    id: 'rstFAKE000000000001',
    name: 'Any two factors',
    status: 'ACTIVE',
    type: 'ACCESS_POLICY',
    priority: 1,
    description: 'Requires two factors',
    system: false,
  },
  {
    id: 'rstFAKE000000000002',
    name: 'Default Policy',
    status: 'INACTIVE',
    type: 'ACCESS_POLICY',
    priority: 2,
    description: 'Catch-all for unassigned apps',
    system: true,
  },
];

const policyRules: OktaPolicyRule[] = [
  {
    id: '0prFAKE000000000001',
    name: 'Catch-all Rule',
    status: 'ACTIVE',
    priority: 1,
    system: true,
  },
  { id: '0prFAKE000000000002', name: 'Contractors', status: 'INACTIVE', priority: 2 },
];

// One stable stub object — same function identities on every render, exactly like
// the memoized real facade.
const api = vi.hoisted(() => ({
  isLoading: false,
  isCancelled: false,
  cancelOperation: vi.fn(),
  listPolicies: vi.fn(async (): Promise<PolicyListResult> => ({ outcome: 'listed', policies: [] })),
  getPolicyRules: vi.fn(async () => [] as OktaPolicyRule[]),
}));

vi.mock('../hooks/useOktaApi', () => ({ useOktaApi: () => api }));

import AuthPoliciesTab from './AuthPoliciesTab';
import { withAddressBar } from '../../test/harness/addressBar';

/** The row's open control for the named policy (its overlay names it by description). */
const openRow = (name: string) =>
  screen
    .getAllByRole('button', { name: 'Open policy' })
    .find(
      (button) =>
        button.getAttribute('aria-describedby') !== null &&
        within(button.closest('[data-testid^="policy-"]') as HTMLElement).queryByText(name),
    ) as HTMLElement;
import { resetEntityCache } from '../cache/entityCache';
import { OktaRequestError } from '../../shared/scheduler/requestResult';
import { selectionStore } from '../selection/selectionStore';

beforeEach(() => {
  vi.clearAllMocks();
  // Both the policy list and each policy's rules live in the module-level entity
  // cache; clear it so one test's fetch never suppresses the next test's.
  resetEntityCache();
  // One side panel, one basket — and it is a module singleton, so a selection
  // made in one test is still banked in the next unless it is emptied here.
  selectionStore.clearAll();
  api.listPolicies.mockResolvedValue({ outcome: 'listed', policies });
  api.getPolicyRules.mockResolvedValue(policyRules);
});

describe('AuthPoliciesTab', () => {
  it('loads access policies on arrival and renders them', async () => {
    render(<AuthPoliciesTab targetTabId={1} oktaOrigin="https://example.okta.com" />);

    expect(await screen.findByText('Any two factors')).toBeInTheDocument();
    expect(screen.getByText('Default Policy')).toBeInTheDocument();

    // Only ACCESS_POLICY is read this release.
    expect(api.listPolicies).toHaveBeenCalledWith('ACCESS_POLICY');
    // The count is the list's own count row now — the header carries no badge.
    expect(screen.getByTestId('policies-count-line')).toHaveTextContent('Showing 2 of 2');
    // Status + system metadata from the validated scalars, in the panel's words.
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Inactive')).toBeInTheDocument();
    expect(screen.getByText('System')).toBeInTheDocument();
  });

  it('filters the list by a name or description substring', async () => {
    const user = userEvent.setup();
    render(<AuthPoliciesTab targetTabId={1} />);
    await screen.findByText('Any two factors');

    const search = screen.getByLabelText('Search auth policies');

    await user.type(search, 'default');
    expect(screen.queryByText('Any two factors')).not.toBeInTheDocument();
    expect(screen.getByText('Default Policy')).toBeInTheDocument();

    // Description matches too.
    await user.clear(search);
    await user.type(search, 'two factors');
    expect(screen.getByText('Any two factors')).toBeInTheDocument();
    expect(screen.queryByText('Default Policy')).not.toBeInTheDocument();

    // No match at all → the "no match" empty state, not the role caveat.
    await user.clear(search);
    await user.type(search, 'zzzz-no-such-policy');
    expect(await screen.findByText('No Matching Policies')).toBeInTheDocument();
  });

  /*
    Retargeted from "lazily fetches a policy's rules on expand and caches them for
    re-expansion": a row no longer expands, it opens the policy's rung.
    The same three facts hold against the rung — nothing read until it opens, one
    read when it does, and a return visit served from the entity cache. The
    disclosure's inert-while-closed assertion pinned the removed disclosure itself.
  */
  it('reads a policy’s rules when its rung opens, and serves a return visit from the cache', async () => {
    const user = userEvent.setup();
    render(withAddressBar('policies', <AuthPoliciesTab targetTabId={1} />));
    await screen.findByText('Any two factors');

    // Nothing fetched until a rung is opened.
    expect(api.getPolicyRules).not.toHaveBeenCalled();

    await user.click(openRow('Any two factors'));

    const rulesList = await screen.findByTestId('policy-rules-list');
    expect(within(rulesList).getByText('Catch-all Rule')).toBeInTheDocument();
    expect(within(rulesList).getByText('Contractors')).toBeInTheDocument();
    expect(api.getPolicyRules).toHaveBeenCalledTimes(1);
    expect(api.getPolicyRules).toHaveBeenCalledWith('rstFAKE000000000001');
    // The header names the policy; the list is hidden behind the rung.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Any two factors');
    expect(screen.getByTestId('policy-detail-view')).toBeInTheDocument();

    // Back, then open it again — served from the entity cache, no second request.
    await user.click(screen.getByRole('button', { name: 'Policies' }));
    expect(screen.queryByTestId('policy-detail-view')).not.toBeInTheDocument();
    await user.click(openRow('Any two factors'));
    expect(await screen.findByTestId('policy-rules-list')).toBeInTheDocument();
    expect(api.getPolicyRules).toHaveBeenCalledTimes(1);
  });

  it('reads no rules on an open rung while the tab is hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AuthPoliciesTab targetTabId={1} />);
    await screen.findByText('Any two factors');

    // Hide the tab in the same commit the rung opens on, then show it again.
    rerender(<AuthPoliciesTab targetTabId={1} isActive={false} />);
    await user.click(openRow('Any two factors'));
    expect(api.getPolicyRules).not.toHaveBeenCalled();

    rerender(<AuthPoliciesTab targetTabId={1} isActive />);
    await waitFor(() => expect(api.getPolicyRules).toHaveBeenCalledTimes(1));
  });

  it('shows an inline danger state when a policy’s rules fail to load', async () => {
    const user = userEvent.setup();
    api.getPolicyRules.mockRejectedValue(new OktaRequestError(503, 'Policy rules unavailable'));

    render(withAddressBar('policies', <AuthPoliciesTab targetTabId={1} />));
    await screen.findByText('Any two factors');

    await user.click(openRow('Any two factors'));

    expect(await screen.findByText('This policy’s rules did not load.')).toBeVisible();
    expect(screen.getByText('Okta returned a server error (503).')).toBeVisible();
    // Retry is the rung's query refetch, which reads the rules again.
    api.getPolicyRules.mockResolvedValue(policyRules);
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('policy-rules-list')).toBeInTheDocument();
    // The rest of the list survives the per-policy failure, behind the rung.
    await user.click(screen.getByRole('button', { name: 'Policies' }));
    expect(screen.getByText('Default Policy')).toBeInTheDocument();
  });

  it('states an empty org as an answer, with no disjunction (D-D)', async () => {
    api.listPolicies.mockResolvedValue({ outcome: 'listed', policies: [] });

    render(<AuthPoliciesTab targetTabId={1} />);

    expect(await screen.findByText('No app authentication policies')).toBeInTheDocument();
    expect(
      screen.getByText('Okta reports this org has no app authentication policies.'),
    ).toBeInTheDocument();
  });

  it('names a refused read as a refusal, and does not call it an empty org', async () => {
    api.listPolicies.mockResolvedValue({ outcome: 'forbidden' });

    render(<AuthPoliciesTab targetTabId={1} />);

    expect(
      await screen.findByText('Policies are not readable by this admin role'),
    ).toBeInTheDocument();
    // The other two answers must be nowhere on screen — that is the whole fix.
    expect(screen.queryByText(/this org has no app authentication policies/)).toBeNull();
    expect(screen.queryByText(/Nothing has been read from Okta yet/)).toBeNull();
  });

  it('routes a refusal to the empty state rather than the error banner', async () => {
    api.listPolicies.mockResolvedValue({ outcome: 'forbidden' });

    render(<AuthPoliciesTab targetTabId={1} />);

    await screen.findByText('Policies are not readable by this admin role');
    // A standing fact about the role is not a transient failure to dismiss.
    expect(screen.queryByRole('button', { name: /dismiss/i })).toBeNull();
  });

  it('renders no mutation affordances anywhere (read-only tab)', async () => {
    const user = userEvent.setup();
    render(<AuthPoliciesTab targetTabId={1} />);
    await screen.findByText('Any two factors');

    await user.click(openRow('Any two factors'));
    await screen.findByTestId('policy-rules-list');

    const forbidden =
      /activate|deactivate|delete|remove|edit|create|save|disable|enable|add rule|new policy/i;
    // `hidden: true`: anywhere includes the list rung hidden behind the detail.
    for (const control of screen.getAllByRole('button', { hidden: true })) {
      const label = `${control.textContent ?? ''} ${control.getAttribute('aria-label') ?? ''}`;
      expect(label).not.toMatch(forbidden);
    }
  });

  it('reports a missing Okta tab instead of fetching', async () => {
    const user = userEvent.setup();
    render(<AuthPoliciesTab />);

    expect(api.listPolicies).not.toHaveBeenCalled();

    // Driven from the empty state's own load prompt, the tab's only remaining
    // load affordance: no tab, no fetch, and the reason said out loud.
    await user.click(screen.getByRole('button', { name: 'Load policies' }));
    await waitFor(() => expect(screen.getByText('No Okta tab connected')).toBeInTheDocument());
    expect(api.listPolicies).not.toHaveBeenCalled();
  });

  /*
    Retargeted: a deep link used to arrive with the list filtered to the
    policy, because the tab had no rung. It now pushes that policy's rung, once.
  */
  it('arrives at a deep-linked policy on its rung, once', async () => {
    const onPolicySelected = vi.fn();
    const { rerender } = render(
      <AuthPoliciesTab
        targetTabId={1}
        selectedPolicyId="rstFAKE000000000002"
        onPolicySelected={onPolicySelected}
      />,
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Default Policy'),
    );
    expect(screen.getByTestId('policy-detail-view')).toBeInTheDocument();
    await waitFor(() => expect(onPolicySelected).toHaveBeenCalledTimes(1));

    // One-shot: the same id arriving again must not push the rung a second time.
    rerender(
      <AuthPoliciesTab
        targetTabId={1}
        selectedPolicyId="rstFAKE000000000002"
        onPolicySelected={onPolicySelected}
      />,
    );
    expect(onPolicySelected).toHaveBeenCalledTimes(1);
  });

  it('waits for the policy list before consuming a deep link into a cold tab', async () => {
    // This tab loads on activation, so a jump lands before the policies do.
    // Consuming the request against an empty list would silently drop it.
    const onPolicySelected = vi.fn();
    const { rerender } = render(
      <AuthPoliciesTab
        targetTabId={1}
        isActive={false}
        selectedPolicyId="rstFAKE000000000002"
        onPolicySelected={onPolicySelected}
      />,
    );

    await waitFor(() => expect(api.listPolicies).not.toHaveBeenCalled());
    expect(onPolicySelected).not.toHaveBeenCalled();

    rerender(
      <AuthPoliciesTab
        targetTabId={1}
        isActive
        selectedPolicyId="rstFAKE000000000002"
        onPolicySelected={onPolicySelected}
      />,
    );

    await waitFor(() => expect(onPolicySelected).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Default Policy');
  });

  it('defers the arrival load while the tab is mounted but not the visible one', async () => {
    // App keeps every visited tab mounted and hides the inactive ones, so the
    // auto-load must wait to be looked at rather than fire in the background.
    const { rerender } = render(<AuthPoliciesTab targetTabId={1} isActive={false} />);

    await waitFor(() => expect(api.listPolicies).not.toHaveBeenCalled());

    rerender(<AuthPoliciesTab targetTabId={1} isActive />);
    expect(await screen.findByText('Any two factors')).toBeInTheDocument();
    expect(api.listPolicies).toHaveBeenCalledTimes(1);
  });
});

describe("AuthPoliciesTab's selection controls", () => {
  /*
    Behavioural, and located by accessible name rather than by which box draws
    them: these pin what select-all *does* across the move of the controls out of
    the list panel and into the rung's action strip. Structure — which row they
    sit in, and what leads it — is asserted where the strip is declared.
  */
  const checkbox = (label: string) => screen.getByRole('checkbox', { name: `Select ${label}` });

  it('takes the searched policies, not the whole loaded list', async () => {
    const user = userEvent.setup();
    render(<AuthPoliciesTab targetTabId={1} />);
    await screen.findByText('Any two factors');

    await user.type(screen.getByLabelText('Search auth policies'), 'default');
    expect(screen.queryByText('Any two factors')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Select all shown' }));
    expect(checkbox('Default Policy')).toBeChecked();

    // Widening the search shows what the narrowed select-all did *not* take.
    await user.clear(screen.getByLabelText('Search auth policies'));
    expect(await screen.findByText('Any two factors')).toBeInTheDocument();
    expect(checkbox('Default Policy')).toBeChecked();
    expect(checkbox('Any two factors')).not.toBeChecked();
  });

  it('disables select-all once it has nothing left to take, and deselect-all gives it back', async () => {
    const user = userEvent.setup();
    render(<AuthPoliciesTab targetTabId={1} />);
    await screen.findByText('Any two factors');

    const selectAll = () => screen.getByRole('button', { name: 'Select all shown' });
    // Non-vacuity: live before the selection, so the disabled state below is the
    // boundary rather than the control's resting state.
    expect(selectAll()).toBeEnabled();
    expect(selectAll()).not.toHaveAttribute('aria-disabled');
    expect(screen.queryByRole('button', { name: 'Deselect shown' })).not.toBeInTheDocument();

    await user.click(selectAll());
    expect(checkbox('Any two factors')).toBeChecked();
    expect(checkbox('Default Policy')).toBeChecked();
    await waitFor(() => expect(selectAll()).toHaveAttribute('aria-disabled', 'true'));

    await user.click(screen.getByRole('button', { name: 'Deselect shown' }));
    expect(checkbox('Any two factors')).not.toBeChecked();
    expect(checkbox('Default Policy')).not.toBeChecked();
    expect(selectAll()).toBeEnabled();
    expect(selectAll()).not.toHaveAttribute('aria-disabled');
  });

  it('states the counts once, above the rows', async () => {
    const user = userEvent.setup();
    render(<AuthPoliciesTab targetTabId={1} />);
    await screen.findByText('Any two factors');

    const line = () => screen.getByTestId('policies-count-line');
    expect(line().textContent).toBe('Showing 2 of 2');

    await user.click(screen.getByRole('button', { name: 'Select all shown' }));
    expect(line().textContent).toBe('Showing 2 of 2 \u00b7 2 selected');

    // And nowhere else: the controls that act on the selection restate nothing
    // this line already owns, so the two can never disagree.
    for (const name of ['Select all shown', 'Deselect shown']) {
      expect(screen.getByRole('button', { name }).textContent).toBe(name);
    }
  });
});
