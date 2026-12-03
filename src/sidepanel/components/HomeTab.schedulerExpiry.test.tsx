/**
 * Home under the real `SchedulerProvider`, with the scheduler reporting the Okta
 * tab's session expired. `useSessionExpiry` reads "not known to be expired"
 * outside a provider (so a story or a test need not mount one); this pins that a
 * consumer mounted where the panel mounts it does observe the expiry, so a
 * provider moved or dropped from the shell goes red here rather than leaving Home
 * silently offering rows that can only fail.
 *
 * The search goes with the session: not drawn while it is expired, its query
 * cleared, focus it held moved to the selected kind, and on recovery it comes back
 * empty without taking focus back.
 *
 * The scheduler state arrives the way the background sends it: the provider's
 * mount read (`getSchedulerState`), then a `schedulerStateChanged` push. The org
 * snapshot and the facade are stubbed as `OrgEntityIndexContext.test` stubs them.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { UseOrgSnapshotResult } from '../cache/useOrgSnapshot';
import type { SchedulerState } from '../../shared/scheduler/types';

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

const { SchedulerProvider } = await import('../contexts/SchedulerContext');
const { NavigationProvider } = await import('../contexts/NavigationContext');
const { OrgEntityIndexProvider } = await import('../contexts/OrgEntityIndexContext');
const { default: HomeTab } = await import('./HomeTab');

const ORIGIN = 'https://example.okta.com';
const TAB = 7;
const HANDLERS = { group: vi.fn(), user: vi.fn(), app: vi.fn(), rule: vi.fn(), policy: vi.fn() };

const state = (expiredSessionTabIds: number[]): SchedulerState => ({
  status: 'idle',
  queueLength: 0,
  activeRequests: 0,
  totalProcessed: 0,
  rateLimitInfo: null,
  cooldownEndsAt: null,
  errorCount: 0,
  lastError: null,
  buckets: [],
  plans: [],
  minRemainingThresholdPercent: 10,
  expiredSessionTabIds,
});

const sendMessage = chrome.runtime.sendMessage as ReturnType<typeof vi.fn>;
const addListener = chrome.runtime.onMessage.addListener as ReturnType<typeof vi.fn>;
let served: SchedulerState = state([]);

beforeEach(() => {
  sendMessage.mockReset();
  addListener.mockReset();
  served = state([]);
  sendMessage.mockImplementation((msg: { action: string }) =>
    Promise.resolve(
      msg.action === 'getSchedulerState' ? { success: true, state: served } : { success: false },
    ),
  );
});

async function renderHome() {
  await act(async () => {
    render(
      <SchedulerProvider>
        <NavigationProvider handlers={HANDLERS}>
          <OrgEntityIndexProvider oktaOrigin={ORIGIN} targetTabId={TAB} enabled>
            <HomeTab
              isActive
              targetTabId={TAB}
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
        </NavigationProvider>
      </SchedulerProvider>,
    );
  });
}

const rowButtons = () =>
  within(screen.getByRole('tabpanel', { name: 'Users' })).queryAllByRole('button');

describe('HomeTab under the real scheduler provider', () => {
  it('observes an expired session the scheduler reports on mount', async () => {
    served = state([TAB]);
    await renderHome();
    await waitFor(() => expect(rowButtons()).toHaveLength(0));
    expect(screen.queryByRole('button', { name: /Okta tab is on/ })).toBeNull();
  });

  it('observes an expiry pushed later, and a recovery after it', async () => {
    await renderHome();
    await waitFor(() => expect(rowButtons().length).toBeGreaterThan(0));

    const listener = addListener.mock.calls.at(-1)?.[0] as (m: unknown) => void;
    act(() => listener({ action: 'schedulerStateChanged', state: state([TAB]) }));
    expect(rowButtons()).toHaveLength(0);

    act(() => listener({ action: 'schedulerStateChanged', state: state([]) }));
    expect(rowButtons().length).toBeGreaterThan(0);
  });

  it('is not fooled by another tab’s expired session', async () => {
    served = state([TAB + 1]);
    await renderHome();
    await waitFor(() => expect(rowButtons().length).toBeGreaterThan(0));
  });

  it('takes the search away with the session, and brings it back empty', async () => {
    const SEARCH = 'Search groups and users by name or email, or paste an id';
    await renderHome();
    await waitFor(() => expect(rowButtons().length).toBeGreaterThan(0));
    const field = screen.getByLabelText(SEARCH) as HTMLInputElement;
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: 'Ada' } });
    expect(field.value).toBe('Ada');

    const listener = addListener.mock.calls.at(-1)?.[0] as (m: unknown) => void;
    act(() => listener({ action: 'schedulerStateChanged', state: state([TAB]) }));
    expect(screen.queryByLabelText(SEARCH)).toBeNull();
    const kind = screen.getByRole('tab', { name: 'Users', selected: true });
    expect(document.activeElement).toBe(kind);

    act(() => listener({ action: 'schedulerStateChanged', state: state([]) }));
    expect((screen.getByLabelText(SEARCH) as HTMLInputElement).value).toBe('');
    // The search's return is not the reader's doing: focus stays where it was.
    expect(document.activeElement).toBe(kind);
  });
});
