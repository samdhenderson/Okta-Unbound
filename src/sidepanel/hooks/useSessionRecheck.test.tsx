/**
 * "Signed out" must clear after signing back in, with nothing else asking Okta.
 *
 * Runs the real `SchedulerProvider` against a real `ApiScheduler` standing in for
 * the background worker, and the real page-context engine against a mocked Okta
 * tab. A read 401s, so the scheduler holds the tab as expired; the admin signs in
 * and the tab reloads (Chrome's `status: 'complete'`). No pane retries anything:
 * the pill must leave "Signed out" on the strength of the recheck alone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { ApiScheduler } from '../../shared/scheduler/apiScheduler';
import { SchedulerProvider } from '../contexts/SchedulerContext';
import OktaContext from '../components/panelTop/OktaContext';
import { resolveOktaContext } from '../components/panelTop/resolveOktaContext';
import { useOktaPageContext } from './useOktaPageContext';
import { useSessionExpiry } from './useSessionExpiry';
import { useSessionRecheck } from './useSessionRecheck';

const TAB = 7;
const URL_ = 'https://example.okta.com/admin/groups';

type Listener = (message: unknown) => void;
type OnUpdated = (id: number, change: { status?: string }, tab: chrome.tabs.Tab) => void;

let scheduler: ApiScheduler;
let signedIn: boolean;
let runtimeListeners: Listener[];
let unsubscribe: () => void;

/** The pill, fed the way the panel top feeds it: a 401 outranks the connection. */
function Pill() {
  const page = useOktaPageContext();
  useSessionRecheck(page);
  const expired = useSessionExpiry(page.targetTabId);
  const state = resolveOktaContext({
    session: expired ? 'signed-out' : page.connectionStatus === 'connected' ? 'live' : 'connecting',
    traffic: 'idle',
    syncing: false,
    syncFailed: false,
    introRunning: false,
    pointingAtOkta: false,
  });
  return <OktaContext state={state} />;
}

beforeEach(() => {
  signedIn = false;
  runtimeListeners = [];
  scheduler = new ApiScheduler({ maxConcurrent: 1 });
  unsubscribe = scheduler.onStateDirty(() => {
    const message = {
      action: 'schedulerStateChanged',
      state: scheduler.getState(),
      metrics: scheduler.getMetrics(),
    };
    runtimeListeners.forEach((l) => l(message));
  });

  (chrome as unknown as { windows: unknown }).windows = {
    getCurrent: vi.fn().mockResolvedValue({ id: 1 }),
  };
  chrome.tabs.query = vi.fn().mockResolvedValue([{ id: TAB, url: URL_, active: true }]);
  chrome.tabs.get = vi.fn();
  // One mock serves both the page probe and the scheduler's Okta fetches.
  chrome.tabs.sendMessage = vi.fn((_tabId: number, msg: { action: string }) => {
    if (msg.action === 'getOktaOrigin') {
      return Promise.resolve({ success: true, data: 'https://example.okta.com' });
    }
    if (msg.action === 'makeApiRequest') {
      return Promise.resolve(
        signedIn
          ? { success: true, data: { id: '00uFAKE0000000000001' } }
          : { success: false, status: 401, error: 'Unauthorized' },
      );
    }
    return Promise.resolve({ success: false });
  }) as unknown as typeof chrome.tabs.sendMessage;

  chrome.runtime.onMessage.addListener = vi.fn((l: Listener) => {
    runtimeListeners.push(l);
  }) as unknown as typeof chrome.runtime.onMessage.addListener;
  chrome.runtime.onMessage.removeListener = vi.fn() as never;
  chrome.runtime.sendMessage = vi.fn(
    async (msg: {
      action: string;
      endpoint: string;
      method: string;
      tabId: number;
      priority?: 'high';
      reason?: string;
    }) => {
      if (msg.action === 'getSchedulerState') {
        return { success: true, state: scheduler.getState() };
      }
      if (msg.action === 'scheduleApiRequest') {
        return scheduler.scheduleRequest(
          msg.endpoint,
          msg.method,
          undefined,
          msg.tabId,
          msg.priority,
          msg.reason,
        );
      }
      return { success: false };
    },
  ) as unknown as typeof chrome.runtime.sendMessage;
});

afterEach(() => {
  unsubscribe();
  scheduler.stop();
});

describe('useSessionRecheck', () => {
  it('clears "Signed out" after a sign-in reload with no other request', async () => {
    await act(async () => {
      render(
        <SchedulerProvider>
          <Pill />
        </SchedulerProvider>,
      );
    });
    await waitFor(() => expect(screen.getByText('Live')).toBeInTheDocument());

    // A read 401s: the scheduler holds the tab as expired.
    await act(async () => {
      await scheduler.scheduleRequest('/api/v1/groups', 'GET', undefined, TAB);
    });
    await waitFor(() => expect(screen.getByText('Signed out')).toBeInTheDocument());

    // Sign in, which reloads the Okta tab. Nothing else asks Okta anything.
    signedIn = true;
    const onUpdated = vi
      .mocked(chrome.tabs.onUpdated.addListener)
      .mock.calls.map(([listener]) => listener as unknown as OnUpdated);
    await act(async () => {
      onUpdated.forEach((l) => l(TAB, { status: 'complete' }, { url: URL_ } as chrome.tabs.Tab));
    });

    await waitFor(() => expect(screen.queryByText('Signed out')).toBeNull(), { timeout: 3000 });
    expect(scheduler.getState().expiredSessionTabIds).toEqual([]);
  });
});
