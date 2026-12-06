/**
 * Tests for Home with the Okta session signed out (the half of the signed-out state that Home's task
 * list owns): the rows are plain text and the Okta tab's chip is not offered,
 * because nothing they lead to can run without a session. The panel top states
 * the expiry once, globally; Home grows no message of its own. The search is not
 * drawn in any of the three states Home is not live in (no Okta tab, signed out,
 * a tab that does not answer), and focus that would have gone to it goes to the
 * selected kind.
 *
 * The session fact is the scheduler's, read through `useSessionExpiry`; it is
 * driven here by a mock of that selector, and the
 * snapshot and the facade are stubbed as `OrgEntityIndexContext.test` stubs them.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import type { UseOrgSnapshotResult } from '../cache/useOrgSnapshot';
import type { ConnectionStatus } from '../hooks/useOktaTabContext';

const expired = vi.hoisted(() => ({ value: false }));
vi.mock('../hooks/useSessionExpiry', () => ({ useSessionExpiry: () => expired.value }));

const snapshot = {
  rows: [],
  records: [],
  isReading: false,
  complete: true,
  lastFullWalkAt: 1,
  isSyncing: false,
  lastError: null,
  lastStatus: null,
  refresh: vi.fn(),
} as unknown as UseOrgSnapshotResult<never>;
vi.mock('../cache/useOrgSnapshot', () => ({ useOrgSnapshot: () => snapshot }));
vi.mock('../hooks/useOktaApi', () => ({ useOktaApi: () => ({}) }));

const { NavigationProvider } = await import('../contexts/NavigationContext');
const { OrgEntityIndexProvider } = await import('../contexts/OrgEntityIndexContext');
const { default: HomeTab } = await import('./HomeTab');

const ORIGIN = 'https://example.okta.com';
const HANDLERS = { group: vi.fn(), user: vi.fn(), app: vi.fn(), rule: vi.fn(), policy: vi.fn() };

async function renderHome({
  targetTabId = 1 as number | null,
  connection = 'connected' as ConnectionStatus,
} = {}) {
  await act(async () => {
    render(
      <NavigationProvider handlers={HANDLERS}>
        <OrgEntityIndexProvider oktaOrigin={ORIGIN} targetTabId={targetTabId} enabled>
          <HomeTab
            isActive
            targetTabId={targetTabId}
            connection={connection}
            oktaOrigin={ORIGIN}
            tabEntity={{ kind: 'user', id: '00uFAKE0000000000001', label: 'Ada Lovelace' }}
            firstRun={{
              invite: 'answered',
              dismissInvite: vi.fn(),
              openGuide: vi.fn(),
              browseGuide: vi.fn(),
            }}
          />
        </OrgEntityIndexProvider>
      </NavigationProvider>,
    );
  });
}

describe('HomeTab with the session signed out', () => {
  it('offers the rows and the Okta tab’s chip while the session is live', async () => {
    expired.value = false;
    await renderHome();
    const panel = screen.getByRole('tabpanel', { name: 'Users' });
    expect(
      within(panel).getByRole('button', { name: /View group membership sources/ }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: /Okta tab is on user Ada Lovelace/ })).toBeTruthy();
  });

  it('makes every row plain text and offers no chip once the session has ended', async () => {
    expired.value = true;
    await renderHome();
    const panel = screen.getByRole('tabpanel', { name: 'Users' });
    expect(within(panel).queryByRole('button')).toBeNull();
    expect(within(panel).getByText('View group membership sources')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Okta tab is on/ })).toBeNull();
    // The sentence under the list promises nothing the plain rows cannot do.
    expect(screen.queryByText(/Nothing changes in Okta until you confirm there/)).toBeNull();
    expect(screen.getByText(/once the panel can reach your Okta session/)).toBeTruthy();
    // The kinds still switch: switching reads nothing.
    expect(screen.getByRole('tablist', { name: 'Tasks by kind' })).toBeTruthy();
  });

  const SEARCH = 'Search groups and users by name or email, or paste an id';

  it('draws the search, focused, while the session is live', async () => {
    expired.value = false;
    await renderHome();
    expect(document.activeElement).toBe(screen.getByLabelText(SEARCH));
  });

  it.each([
    ['no Okta tab', { targetTabId: null, connection: 'error' as const }, false],
    ['the session signed out', {}, true],
    ['an Okta tab that does not answer', { connection: 'error' as const }, false],
  ])('draws no search with %s, and focuses the selected kind', async (_, props, signedOut) => {
    expired.value = signedOut;
    await renderHome(props);
    expect(screen.queryByLabelText(SEARCH)).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Users', selected: true }));
  });
});
