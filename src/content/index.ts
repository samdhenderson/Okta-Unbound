/**
 * @module content/index
 * @description The content script injected into Okta pages. It is the only context holding the
 * authenticated session, so every Okta fetch happens here. It routes runtime messages for page
 * context (group, user, app, policy, Okta origin) and for the generic API requests relayed by
 * the background scheduler.
 *
 * @remarks
 * - Messages from any sender other than this extension are rejected.
 * - Credentials and the XSRF token are never stored or messaged (`content/apiRequest`).
 * - A second injection into a page that already has a live script skips initialization.
 *
 * @see `useOktaApi` for the side-panel side of the conversation.
 */

import type { AppInfo, MessageRequest, MessageResponse, PolicyInfo } from '../shared/types';
import { createLogger } from '../shared/utils/logger';
import { oktaAppListItemSchema, oktaPolicyListItemSchema, parseOkta } from '../shared/schemas/okta';
import {
  extractAppIdFromUrl,
  extractAppNameFromPage,
  extractPolicyIdFromUrl,
  extractPolicyNameFromPage,
} from './pageContext';
import { handleMakeApiRequest } from './apiRequest';
import { handleExtractSamlResponse } from './samlRequest';
import { injectIndicator } from './indicator';
import { handleGetGroupInfo } from './groupHandlers';
import { handleGetUserInfo } from './userHandlers';

declare global {
  interface Window {
    /**
     * Liveness probe left by the content script that claimed this page. The
     * closure reads `chrome.runtime.id` from the claimant's own extension
     * context, so only a still-live script of this extension returns the current
     * id. See {@link isDuplicateInjection}.
     */
    __oktaUnboundClaim?: () => string | undefined;
  }
}

const log = createLogger('Content');

log.debug('Content script loaded', {
  readyState: document.readyState,
});

// `onInstalled` re-injects this script into already-open Okta tabs, and a tab
// Chrome already gave a fresh script would then run two copies that both answer
// every message. The claim is a liveness probe rather than a static flag: a
// static marker would survive from a pre-update orphaned script and wrongly make
// the re-injected script bail, leaving the tab with no live listener. A live
// same-extension claimant returns the current id (duplicate — skip); an orphaned
// one's context is invalidated and throws (stale claim — proceed).
const isDuplicateInjection = (() => {
  try {
    return window.__oktaUnboundClaim?.() === chrome.runtime.id;
  } catch {
    // The previous claimant's extension context is invalidated — stale claim.
    return false;
  }
})();

if (isDuplicateInjection) {
  log.debug('Content script already active on this page; skipping initialization');
} else {
  window.__oktaUnboundClaim = () => chrome.runtime.id;
}

/**
 * Route one runtime message.
 *
 * @returns `true` whenever a response will be sent (a literal `true`, never a promise, because
 * MV3 closes the channel on a promise), and `false` for a rejected sender.
 */
function handleMessage(
  request: MessageRequest,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: MessageResponse) => void,
): boolean {
  // Only this extension's own contexts are trusted senders.
  if (sender.id !== chrome.runtime.id) {
    log.warn('Ignoring message from foreign sender');
    return false;
  }

  log.debug('Received message', {
    action: request.action,
    from: sender.id,
  });

  switch (request.action) {
    case 'getGroupInfo':
      handleGetGroupInfo().then(sendResponse);
      return true;

    case 'getUserInfo':
      handleGetUserInfo().then(sendResponse);
      return true;

    case 'getAppInfo':
      handleGetAppInfo().then(sendResponse);
      return true;

    case 'getPolicyInfo':
      handleGetPolicyInfo().then(sendResponse);
      return true;

    case 'makeApiRequest':
      if (!request.endpoint) {
        sendResponse({ success: false, error: 'Missing endpoint' });
        return true;
      }
      handleMakeApiRequest(request.endpoint, request.method, request.body).then(sendResponse);
      return true;

    case 'extractSamlResponse':
      if (!request.endpoint) {
        sendResponse({ success: false, error: 'Missing endpoint' });
        return true;
      }
      // Answers with one base64 assertion or a failure. The fetched page never
      // crosses this boundary (`content/samlRequest`).
      handleExtractSamlResponse(request.endpoint).then(sendResponse);
      return true;

    case 'getOktaOrigin':
      sendResponse({ success: true, data: window.location.origin });
      return true;

    default:
      log.warn('Unknown action', { action: request.action });
      sendResponse({ success: false, error: 'Unknown action' });
      return true;
  }
}

if (!isDuplicateInjection) {
  chrome.runtime.onMessage.addListener(handleMessage);
}

/**
 * Resolve the current page's app ID and name.
 *
 * The id comes from the URL and the name from the page heading; a single
 * `GET /api/v1/apps/{id}` read runs only when the DOM came up empty, because this
 * handler re-detects on every navigation of the live Okta tab. The
 * payload is zod-validated before any field is read; a validation failure, like a
 * failed request, degrades silently to the URL/DOM data.
 *
 * `appLabel` is therefore populated only on that fallback path: the DOM cannot
 * supply it and nothing renders it today.
 *
 * @returns A response carrying {@link AppInfo}, or an error when not on an app page.
 */
async function handleGetAppInfo(): Promise<MessageResponse<AppInfo>> {
  log.debug('Processing getAppInfo request');

  try {
    const url = window.location.href;
    log.debug('Current page location', { path: window.location.pathname });

    const appId = extractAppIdFromUrl(url);
    log.debug('Extracted appId', { appId });

    if (!appId) {
      return {
        success: false,
        error: 'Not on an app page. Please navigate to a specific app page.',
      };
    }

    let appName = extractAppNameFromPage();
    let appLabel: string | undefined;
    log.debug('Extracted appName from page', { found: Boolean(appName) });

    if (!appName) {
      log.debug('Fetching app details from API');
      try {
        const response = await handleMakeApiRequest(
          `/api/v1/apps/${encodeURIComponent(appId)}`,
          'GET',
        );
        if (response.success && response.data) {
          // `oktaAppListItemSchema` is the lenient app contract (only `id` is
          // required), reused rather than redeclared so this handler cannot drift
          // from the schema the app walks trust. A validation miss throws to the
          // `catch` below and degrades to the URL/DOM data.
          const app = parseOkta(oktaAppListItemSchema, response.data, 'GET /api/v1/apps/{id}');
          appName = app.name || app.label || 'Unknown';
          appLabel = app.label;
          log.debug('Fetched app details from API', {
            hasName: Boolean(appName),
            hasLabel: Boolean(appLabel),
          });
        }
      } catch {
        // Throws: the request and parseOkta; its message can echo Okta field values. Fixed string only.
        log.warn('Failed to fetch app details from API');
      }
    }

    const result = {
      appId,
      appName: appName || 'Unknown',
      appLabel,
    };

    log.debug('getAppInfo result', {
      appId: result.appId,
      hasName: result.appName !== 'Unknown',
      hasLabel: Boolean(result.appLabel),
    });
    return {
      success: true,
      data: result,
    };
  } catch (error) {
    // Fixed string only: the message can echo Okta field values.
    log.error('getAppInfo error');
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Resolve the current page's authentication/access policy ID and name.
 *
 * Mirrors {@link handleGetAppInfo}: the page heading is read first and
 * `GET /api/v1/policies/{id}` is issued only when the page yields no name, so a
 * request whose answer the DOM already holds is never spent.
 *
 * Read-only and identity-only: nothing here scrapes policy settings or rules out
 * of the page markup.
 *
 * @returns A response carrying {@link PolicyInfo}, or an error when not on a policy page.
 */
async function handleGetPolicyInfo(): Promise<MessageResponse<PolicyInfo>> {
  log.debug('Processing getPolicyInfo request');

  try {
    const url = window.location.href;
    log.debug('Current page location', { path: window.location.pathname });

    const policyId = extractPolicyIdFromUrl(url);
    log.debug('Extracted policyId', { policyId });

    if (!policyId) {
      return {
        success: false,
        error: 'Not on an authentication policy page. Please navigate to a specific policy page.',
      };
    }

    let policyName = extractPolicyNameFromPage();
    log.debug('Extracted policyName from page', { found: Boolean(policyName) });

    if (!policyName) {
      // `policyId` already matched the alphanumeric shape guard in
      // extractPolicyIdFromUrl; it is encoded anyway, like every id segment.
      log.debug('Fetching policy details from API');
      try {
        const response = await handleMakeApiRequest(
          `/api/v1/policies/${encodeURIComponent(policyId)}`,
          'GET',
        );
        if (response.success && response.data) {
          const policy = parseOkta(
            oktaPolicyListItemSchema,
            response.data,
            'GET /api/v1/policies/{id}',
          );
          policyName = policy.name || null;
          log.debug('Fetched policy details from API', { hasName: Boolean(policyName) });
        }
      } catch {
        // Throws: the request and parseOkta; its message can echo Okta field values. Fixed string only.
        log.warn('Failed to fetch policy details from API');
      }
    }

    const result: PolicyInfo = { policyId, policyName };

    log.debug('getPolicyInfo result', {
      policyId: result.policyId,
      hasName: Boolean(result.policyName),
    });
    return {
      success: true,
      data: result,
    };
  } catch (error) {
    // Fixed string only: the message can echo Okta field values.
    log.error('getPolicyInfo error');
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

// Skipped entirely for a duplicate injection: the page already has a live script
// and its indicator.
if (!isDuplicateInjection) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      log.debug('DOMContentLoaded fired');
      injectIndicator();
    });
  } else {
    log.debug('DOM already loaded, injecting indicator');
    injectIndicator();
  }
}
