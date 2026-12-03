/**
 * App-level first-run tests.
 *
 * There is no welcome screen: the shell renders at once; the panel top's intro
 * plays once, and Home's invitation to the guide stays above its tasks until it
 * is answered. Pinned here: the shell renders whatever the flags hold, the
 * invitation shows exactly while the welcome flag is unset, Dismiss writes that
 * flag, and the intro's flag is written once the intro has finished or been
 * skipped — never while it is still playing. `useFirstRun`'s own suite covers
 * the read states and Replay; `usePanelTopIntro`'s covers the intro's clock.
 *
 * jsdom has no stylesheet, so motion is off and the intro lands on `done` at
 * once — except in the one case that switches it on to watch the hand-off.
 *
 * Message passing is chrome-based (not fetch), so MSW does not apply. The org
 * snapshot is IndexedDB-backed and jsdom has none, so `idb` is faked with an
 * empty store: these cases never leave the Home tab.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { ProgressProvider } from './contexts/ProgressContext';
import { WELCOME_SEEN_STORAGE_KEY } from '../shared/storage/welcomeStore';
import { GREETING_PLAYED_STORAGE_KEY } from '../shared/storage/greetingStore';

const motion = vi.hoisted(() => ({ available: false }));
vi.mock('./theme/motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./theme/motion')>()),
  motionAvailable: () => motion.available,
}));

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
  motion.available = false;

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

const invite = () => screen.queryByText(/^Home lists what the panel can do in your Okta org/);

/** Every `chrome.storage.local.set` call that wrote `key`. */
const writesOf = (key: string) => storageSet.mock.calls.filter(([value]) => value?.[key] === true);

/** Answer `chrome.storage.local.get` for the given flags; every other key is unset. */
const storeFlags = (flags: Record<string, boolean>) =>
  storageGet.mockImplementation(async (key: unknown) =>
    typeof key === 'string' && key in flags ? { [key]: flags[key] } : {},
  );

describe('App first run', () => {
  it('renders the panel’s navigation at once with no flag set', async () => {
    renderApp();

    // The Menu button is the way to every section; the first run must not hold it back.
    expect(await screen.findByRole('button', { name: 'Menu' })).toBeInTheDocument();
  });

  it('offers the guide on Home until the welcome flag is set, and Dismiss sets it', async () => {
    storeFlags({ [GREETING_PLAYED_STORAGE_KEY]: true });
    const uev = userEvent.setup();
    renderApp();

    expect(
      await screen.findByText(/^Home lists what the panel can do in your Okta org/),
    ).toBeInTheDocument();
    await uev.click(screen.getByRole('button', { name: 'Dismiss' }));

    expect(invite()).not.toBeInTheDocument();
    await waitFor(() => expect(writesOf(WELCOME_SEEN_STORAGE_KEY)).toHaveLength(1));
  });

  it('offers no guide when the welcome flag is set', async () => {
    storeFlags({ [GREETING_PLAYED_STORAGE_KEY]: true, [WELCOME_SEEN_STORAGE_KEY]: true });
    renderApp();

    expect(await screen.findByRole('tablist', { name: 'Tasks by kind' })).toBeInTheDocument();
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(invite()).not.toBeInTheDocument();
    expect(writesOf(GREETING_PLAYED_STORAGE_KEY)).toHaveLength(0);
  });

  // jsdom has no stylesheet, so the intro lands at rest at once and is recorded.
  it('records the intro as played after its first show', async () => {
    storeFlags({ [WELCOME_SEEN_STORAGE_KEY]: true });
    renderApp();
    await screen.findByRole('tablist', { name: 'Tasks by kind' });

    await waitFor(() => expect(writesOf(GREETING_PLAYED_STORAGE_KEY)).toHaveLength(1));
  });

  it('holds the menu through the intro and records nothing; Escape ends it and records it', async () => {
    motion.available = true;
    storeFlags({ [WELCOME_SEEN_STORAGE_KEY]: true });
    const uev = userEvent.setup();
    renderApp();

    // The intro is playing: nothing is recorded while it plays.
    const mark = await screen.findByRole('button', { name: 'Menu' });
    await waitFor(() => expect(storageGet).toHaveBeenCalledWith(GREETING_PLAYED_STORAGE_KEY));
    // Let the flag read land: the intro is then "play", and running.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(writesOf(GREETING_PLAYED_STORAGE_KEY)).toHaveLength(0);
    await uev.keyboard('{Escape}');

    await waitFor(() => expect(writesOf(GREETING_PLAYED_STORAGE_KEY)).toHaveLength(1));
    // The intro is over, so the Menu button now opens the launchpad.
    await uev.click(mark);
    expect(mark).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('searchbox', { name: 'Search Okta' })).toBeInTheDocument();
  });

  it('a tap on the Menu button during the intro finishes it without opening the menu', async () => {
    motion.available = true;
    storeFlags({ [WELCOME_SEEN_STORAGE_KEY]: true });
    const uev = userEvent.setup();
    renderApp();

    const mark = await screen.findByRole('button', { name: 'Menu' });
    await uev.click(mark);

    // The spine's section list is always mounted (inert while closed), so the
    // menu being shut is read from the button and the absent launchpad surface.
    expect(mark).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('searchbox', { name: 'Search Okta' })).not.toBeInTheDocument();
    await waitFor(() => expect(writesOf(GREETING_PLAYED_STORAGE_KEY)).toHaveLength(1));
  });
});
