/**
 * @module content/idEncoding.test
 * @description Pins that every page-context read in the content script sends the
 * page's id as one encoded path segment (D-167).
 *
 * The URL extractors in `pageContext` already admit only `[A-Za-z0-9]` ids, so
 * this is the second line: the extractors are mocked to hand back a hostile id
 * (`x/lifecycle/deactivate`) so the request path is what is under test, not the
 * regexes. `handleMakeApiRequest` is mocked at the module seam — the endpoint it
 * receives is the one fetched.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { MessageRequest, MessageResponse } from '../shared/types';

const HOSTILE = 'x/lifecycle/deactivate';
const SEGMENT = 'x%2Flifecycle%2Fdeactivate';

const handleMakeApiRequest = vi.hoisted(() => vi.fn());

vi.mock('./apiRequest', () => ({ handleMakeApiRequest }));
vi.mock('./indicator', () => ({ injectIndicator: vi.fn() }));
vi.mock('./pageContext', () => ({
  extractGroupIdFromUrl: () => HOSTILE,
  extractUserIdFromUrl: () => HOSTILE,
  extractAppIdFromUrl: () => HOSTILE,
  extractPolicyIdFromUrl: () => HOSTILE,
  // No name on the page, so every handler takes its API path.
  extractGroupNameFromPage: () => null,
  extractUserNameFromPage: () => null,
  extractAppNameFromPage: () => null,
  extractPolicyNameFromPage: () => null,
}));

type Listener = (
  request: MessageRequest,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: MessageResponse) => void,
) => unknown;

/** Import the content script fresh and dispatch one action through its router. */
async function dispatch(action: MessageRequest['action']): Promise<void> {
  const addListener = vi.fn();
  globalThis.chrome = {
    runtime: { id: 'test-extension', onMessage: { addListener, removeListener: vi.fn() } },
  } as unknown as typeof chrome;
  vi.resetModules();
  await import('./index');
  const listener = addListener.mock.calls[0][0] as Listener;
  await new Promise<MessageResponse>((resolve) => {
    listener({ action } as MessageRequest, { id: 'test-extension' }, resolve);
  });
}

beforeEach(() => {
  handleMakeApiRequest.mockReset();
  handleMakeApiRequest.mockResolvedValue({ success: false, error: 'unrouted' });
  // Each import claims the window; clear it so the next import is not a duplicate.
  delete (window as { __oktaUnboundClaim?: unknown }).__oktaUnboundClaim;
});

describe('content-script page reads (D-167)', () => {
  it.each([
    ['getGroupInfo', `/api/v1/groups/${SEGMENT}`],
    ['getUserInfo', `/api/v1/users/${SEGMENT}`],
    ['getAppInfo', `/api/v1/apps/${SEGMENT}`],
    ['getPolicyInfo', `/api/v1/policies/${SEGMENT}`],
  ] as const)('%s sends a hostile id as one encoded segment', async (action, endpoint) => {
    await dispatch(action);

    expect(handleMakeApiRequest).toHaveBeenCalledTimes(1);
    expect(handleMakeApiRequest).toHaveBeenCalledWith(endpoint, 'GET');
  });
});
