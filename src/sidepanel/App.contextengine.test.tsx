/**
 * App-level tests for the single context engine (`D-062`).
 *
 * These pin **one** `chrome.tabs.onUpdated` listener and **one** origin resolution
 * per navigation, with detection landing on the new entity afterwards. Nothing in
 * the panel suspends the engine.
 *
 * Message passing is chrome-based, so MSW does not apply; the chrome surface is
 * mocked the way `App.tabpersistence.test.tsx` does, and `idb` is faked because
 * jsdom has no IndexedDB.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { ProgressProvider } from './contexts/ProgressContext';
import { WELCOME_SEEN_STORAGE_KEY } from '../shared/storage/welcomeStore';
import { GREETING_PLAYED_STORAGE_KEY } from '../shared/storage/greetingStore';

const ORIGIN = 'https://example.okta.com';

// An empty snapshot: these cases are about the context engine, so every
// collection read the shell makes at boot answers with nothing.
const { fakeDB } = vi.hoisted(() => ({
  fakeDB: {
    get: async () => undefined,
    put: async () => undefined,
    delete: async () => undefined,
    getAllFromIndex: async () => [],
    getAllKeysFromIndex: async () => [],
    transaction: () => ({
      store: { put: async () => undefined, delete: async () => undefined },
      done: Promise.resolve(),
    }),
  },
}));

vi.mock('idb', () => ({ openDB: vi.fn(async () => fakeDB) }));

const ENGINEERING = { groupId: '00g1', groupName: 'Engineering' };
const FINANCE = { groupId: '00g2', groupName: 'Finance' };

const OKTA_TAB = { id: 1, active: true, url: `${ORIGIN}/admin/group/00g1`, windowId: 1 };

const tabsSendMessage = vi.fn();
const runtimeSendMessage = vi.fn();

/** Answer the content-script probes as if the tab were on `group`'s page. */
function onGroupPage(group: { groupId: string; groupName: string }) {
  tabsSendMessage.mockImplementation(async (_tabId: number, msg: { action: string }) => {
    if (msg.action === 'getOktaOrigin') return { success: true, data: ORIGIN };
    if (msg.action === 'getGroupInfo') return { success: true, data: group };
    return { success: false };
  });
}

/** Every `getOktaOrigin` the panel has sent so far — one per probe cycle, per engine. */
const originCalls = () =>
  tabsSendMessage.mock.calls.filter(([, msg]) => msg?.action === 'getOktaOrigin').length;

/** The `chrome.tabs.onUpdated` listeners the panel registered. */
const updateListeners = () =>
  (chrome.tabs.onUpdated.addListener as ReturnType<typeof vi.fn>).mock.calls;

/** Drive a real navigation of the live Okta tab at every registered listener. */
function navigateTo(url: string) {
  const tab = { ...OKTA_TAB, url };
  (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([tab]);
  for (const [listener] of updateListeners()) {
    (listener as (id: number, c: { url?: string }, t: unknown) => void)(1, { url }, tab);
  }
}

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
      sendMessage: tabsSendMessage,
      onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
      onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    windows: { getCurrent: vi.fn(async () => ({ id: 1 })) },
    storage: {
      // No callback is ever invoked, so nothing is restored from storage — these
      // cases are about live detection, not persistence. The one promise-style
      // reads, the first-run flags, answer "set" so Home is at rest.
      local: {
        get: vi.fn((keys: unknown) =>
          keys === WELCOME_SEEN_STORAGE_KEY || keys === GREETING_PLAYED_STORAGE_KEY
            ? Promise.resolve({ [keys]: true })
            : undefined,
        ),
        set: vi.fn(),
        remove: vi.fn(),
      },
      sync: { get: vi.fn(), set: vi.fn(), remove: vi.fn() },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  } as unknown as typeof chrome;

  onGroupPage(ENGINEERING);
  runtimeSendMessage.mockImplementation(async () => ({ success: true, data: [] }));
});

const renderApp = () =>
  render(
    <ProgressProvider>
      <App />
    </ProgressProvider>,
  );

describe('App context engine', () => {
  it('probes the live tab once per navigation, from one listener', async () => {
    renderApp();

    // The panel top's offer naming the group is the proof the probe landed and reached
    // the chrome — the same detection the feature tabs' target tab comes from.
    // Queried by the offer's own region, so no other surface naming the group can pass it.
    expect(await screen.findByRole('group', { name: 'Okta tab offer' })).toHaveTextContent(
      'Engineering',
    );

    // One engine means one listener and one `getOktaOrigin` round trip per boot.
    expect(updateListeners()).toHaveLength(1);
    expect(originCalls()).toBe(1);

    const before = originCalls();
    navigateTo(`${ORIGIN}/admin/group/00g2`);
    onGroupPage(FINANCE);

    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'Okta tab offer' })).toHaveTextContent('Finance'),
    );
    expect(originCalls()).toBe(before + 1);
  });
});
