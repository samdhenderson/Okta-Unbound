/**
 * App-level first-run tests.
 *
 * There is no welcome screen: the shell renders at once, and a new reader is
 * welcomed on Home — the concierge's typed greeting plays once, and its
 * invitation to the guide stays until it is answered. Pinned here: the rail
 * renders whatever the flags hold, the invitation shows exactly while the
 * welcome flag is unset, Dismiss writes that flag, and a first show writes
 * the greeting flag. `useFirstRun`'s own suite covers the read states and
 * Replay; `ConciergeGreeting`'s stories cover the show itself.
 *
 * Message passing is chrome-based (not fetch), so MSW does not apply. The org
 * snapshot is IndexedDB-backed and jsdom has none, so `idb` is faked with an
 * empty store: these cases never leave the Home tab.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { ProgressProvider } from './contexts/ProgressContext';
import { WELCOME_SEEN_STORAGE_KEY } from '../shared/storage/welcomeStore';
import { GREETING_PLAYED_STORAGE_KEY } from '../shared/storage/greetingStore';

vi.mock('idb', () => ({
  openDB: vi.fn(async () => ({
    get: async () => undefined,
    put: async () => {},
    delete: async () => {},
    getAllFromIndex: async () => [],
    getAllKeysFromIndex: async () => [],
    transaction: () => ({
      store: { put: async () => {}, delete: async () => {} },
      done: Promise.resolve(),
    }),
  })),
}));

const ORIGIN = 'https://example.okta.com';

const OKTA_TAB = {
  id: 1,
  active: true,
  url: `${ORIGIN}/admin/groups`,
  windowId: 1,
};

const runtimeSendMessage = vi.fn();
const tabsSendMessage = vi.fn();
const storageGet = vi.fn();
const storageSet = vi.fn();
const storageRemove = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();

  globalThis.chrome = {
    runtime: {
      sendMessage: runtimeSendMessage,
      getURL: (p: string) => p,
      onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      lastError: undefined,
    },
    tabs: {
      query: vi.fn(async () => [OKTA_TAB]),
      get: vi.fn(),
      reload: vi.fn(),
      create: vi.fn(async () => ({})),
      sendMessage: tabsSendMessage,
      onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
      onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    windows: { getCurrent: vi.fn(async () => ({ id: 1 })) },
    storage: {
      local: { get: storageGet, set: storageSet, remove: storageRemove },
      sync: { get: storageGet, set: storageSet, remove: vi.fn() },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  } as unknown as typeof chrome;

  storageGet.mockResolvedValue({});
  storageSet.mockResolvedValue(undefined);
  storageRemove.mockResolvedValue(undefined);

  tabsSendMessage.mockImplementation(async (_tabId: number, msg: { action: string }) => {
    if (msg.action === 'getOktaOrigin') return { success: true, data: ORIGIN };
    return { success: false };
  });

  runtimeSendMessage.mockImplementation(async () => ({ success: true, data: [] }));
});

const renderApp = () =>
  render(
    <ProgressProvider>
      <App />
    </ProgressProvider>,
  );

const invite = () => screen.queryByText(/^New to Okta Unbound\?/);

/** Every `chrome.storage.local.set` call that wrote `key`. */
const writesOf = (key: string) => storageSet.mock.calls.filter(([value]) => value?.[key] === true);

/** Answer `chrome.storage.local.get` for the given flags; every other key is unset. */
const storeFlags = (flags: Record<string, boolean>) =>
  storageGet.mockImplementation(async (key: unknown) =>
    typeof key === 'string' && key in flags ? { [key]: flags[key] } : {},
  );

describe('App first run', () => {
  it('renders the rail at once with no flag set', async () => {
    renderApp();

    expect(await screen.findByRole('tablist', { name: 'Main sections' })).toBeInTheDocument();
  });

  it('offers the guide on Home until the welcome flag is set, and Dismiss sets it', async () => {
    storeFlags({ [GREETING_PLAYED_STORAGE_KEY]: true });
    const uev = userEvent.setup();
    renderApp();

    expect(await screen.findByText(/^New to Okta Unbound\?/)).toBeInTheDocument();
    await uev.click(screen.getByRole('button', { name: 'Dismiss' }));

    expect(invite()).not.toBeInTheDocument();
    await waitFor(() => expect(writesOf(WELCOME_SEEN_STORAGE_KEY)).toHaveLength(1));
  });

  it('offers no guide when the welcome flag is set', async () => {
    storeFlags({ [GREETING_PLAYED_STORAGE_KEY]: true, [WELCOME_SEEN_STORAGE_KEY]: true });
    renderApp();

    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeInTheDocument();
    expect(invite()).not.toBeInTheDocument();
    expect(writesOf(GREETING_PLAYED_STORAGE_KEY)).toHaveLength(0);
  });

  // jsdom finishes the typed show at once; skipping it mid-type is a story.
  it('records the greeting as played after its first show', async () => {
    storeFlags({ [WELCOME_SEEN_STORAGE_KEY]: true });
    renderApp();
    await screen.findByRole('region', { name: 'Welcome' });

    await waitFor(() => expect(writesOf(GREETING_PLAYED_STORAGE_KEY)).toHaveLength(1));
  });
});
