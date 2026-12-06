/**
 * @module content/apiRequest
 * @description The same-origin authenticated fetch primitive for the Okta content script, and the
 * single choke point every content-script API call flows through.
 *
 * @remarks
 * - The endpoint must be a same-origin single-`/` path (no absolute or protocol-relative URLs)
 *   that survives path normalisation, and the method must be allow-listed. A request that fails
 *   a check is answered with a failure carrying `NO_HTTP_STATUS`.
 * - The XSRF token is scraped from the page DOM per request and is never persisted, messaged,
 *   or logged.
 * - Only the response headers in an allow-list leave this script.
 *
 * @see `content/index` for the message routing that consumes this primitive.
 */

import type { ApiResponse } from '../shared/types';
import { NO_HTTP_STATUS } from '../shared/scheduler/requestResult';
import { createLogger } from '../shared/utils/logger';
import { isNormalizedPath } from '../shared/utils/apiPath';
import { oktaErrorCauses } from '../shared/schemas/okta';

const log = createLogger('Content');

/** HTTP methods the content script is permitted to send to the Okta origin. */
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * The only response headers that cross the message boundary to the background: an
 * allow-list, not the whole bag. Every entry has a named consumer, and adding one means
 * naming its consumer here.
 *
 * - `x-rate-limit-limit` / `-remaining` / `-reset`: `rateLimitDetector.parseHeaders`.
 * - `link`: every paginated walk.
 * - `x-total-count`: `syncMeta.readTotalCount` and the app-users count probe.
 * - `x-okta-request-id`: `coreApi.makeApiRequest` records it for this panel's own writes,
 *   so Activity can mark those System Log events as Unbound's
 *   (`sidepanel/activity/recordedRequestIds`, memory only).
 *
 * Lowercase is load-bearing: `RateLimitDetector` reads lowercase keys.
 */
const FORWARDED_RESPONSE_HEADERS = [
  'x-rate-limit-limit',
  'x-rate-limit-remaining',
  'x-rate-limit-reset',
  'link',
  'x-total-count',
  'x-okta-request-id',
] as const;

/**
 * Project a response's headers down to {@link FORWARDED_RESPONSE_HEADERS}.
 *
 * @returns Only the allow-listed keys that were present. Absent headers are
 * omitted rather than set to `''`, which consumers treat differently.
 */
function collectForwardedHeaders(source: Response['headers']): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = source.get(name);
    if (value !== null) headers[name] = value;
  }
  return headers;
}

/**
 * Build a failure response. `status` is required rather than defaulted so this
 * file cannot grow a status-less failure by omission: the scheduler's
 * `RequestFailure` arm promises every failure carries one.
 *
 * @param error - Human-readable summary. Never a response body, token, or PII.
 */
function failure(error: string, status: number): ApiResponse {
  return { success: false, error, status };
}

/**
 * Read the XSRF token from the page's `_xsrfToken` element, fresh at fetch time.
 * Never persisted, messaged, or logged.
 *
 * @returns The token text, or an empty string when the element is absent.
 */
function getXsrfToken(): string {
  const xsrfElement = document.getElementById('_xsrfToken');
  return xsrfElement ? xsrfElement.textContent || '' : '';
}

/**
 * Whether `endpoint` is a plain same-origin path (`/api/...`). Rejects absolute
 * URLs and protocol-relative `//host` forms so a malformed or hostile message
 * can never redirect the authenticated fetch off the Okta org.
 */
export function isSameOriginPath(endpoint: string): boolean {
  if (typeof endpoint !== 'string' || !endpoint.startsWith('/') || endpoint.startsWith('//')) {
    return false;
  }
  try {
    return new URL(endpoint, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Perform an authenticated same-origin fetch against the Okta org and normalize
 * the result into an {@link ApiResponse}. The endpoint must be a same-origin path
 * and the method must be allow-listed.
 *
 * @param endpoint - Same-origin API path (must start with a single `/`).
 * @param body - Optional JSON body (ignored for `GET`).
 * @returns A normalized response. Every failure carries a `status`: the real one
 * when Okta answered, else {@link NO_HTTP_STATUS}.
 */
export async function handleMakeApiRequest(
  endpoint: string,
  method: string = 'GET',
  body?: unknown,
): Promise<ApiResponse> {
  // Lazy: this runs on every request, and a production build never writes it.
  log.debugLazy(() => [
    'makeApiRequest called',
    { endpoint: endpoint.split('?')[0], method, hasBody: !!body },
  ]);

  if (!isSameOriginPath(endpoint)) {
    log.warn('Rejected API request: endpoint is not a same-origin path');
    return failure('Rejected request: endpoint must be a same-origin path', NO_HTTP_STATUS);
  }

  // Same-origin is only half the question. The URL below is built by
  // concatenation, so a path that *parses* to somewhere else than it reads —
  // `/api/v1/../admin/users` — passes the origin check and fetches the admin
  // console. The path must be the path it appears to be. The query string is
  // deliberately not normalised: Okta's `search` expressions carry spaces and
  // quotes, and `fetch` encodes them correctly on its own.
  if (!isNormalizedPath(endpoint)) {
    log.warn('Rejected API request: endpoint path does not survive normalization');
    return failure('Rejected request: endpoint path is not normalized', NO_HTTP_STATUS);
  }

  const normalizedMethod = (method || 'GET').toUpperCase();
  if (!ALLOWED_METHODS.has(normalizedMethod)) {
    log.warn('Rejected API request: unsupported HTTP method', { method: normalizedMethod });
    return failure('Rejected request: unsupported HTTP method', NO_HTTP_STATUS);
  }

  try {
    const url = window.location.origin + endpoint;

    const xsrfToken = getXsrfToken();
    // Never log the token or any preview of it — only whether one was found.
    log.debug('XSRF token check', { present: xsrfToken.length > 0 });

    const options: RequestInit = {
      method: normalizedMethod,
      headers: {
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache, no-store',
        'X-Requested-With': 'XMLHttpRequest',
        ...(xsrfToken && { 'X-Okta-Xsrftoken': xsrfToken }),
      },
      credentials: 'include',
      cache: 'no-store',
      mode: 'cors',
      redirect: 'follow',
    };

    if (body && normalizedMethod !== 'GET') {
      options.body = JSON.stringify(body);
    }

    log.debug('About to call fetch()');
    const response = await fetch(url, options);
    log.debug('fetch() completed');

    log.debugLazy(() => [
      'Okta API response',
      { endpoint: endpoint.split('?')[0], status: response.status, ok: response.ok },
    ]);

    // Only the headers a consumer actually reads leave this script.
    const headers = collectForwardedHeaders(response.headers);

    // DELETE answers with an empty body.
    if (normalizedMethod === 'DELETE' && response.ok) {
      return {
        success: true,
        data: null,
        headers,
        status: response.status,
      };
    }

    let data: unknown = null;
    const contentType = response.headers.get('content-type');
    if (contentType?.includes('application/json')) {
      try {
        data = await response.json();
      } catch {
        log.warn('Failed to parse JSON response');
      }
    }

    if (!response.ok) {
      const errorBody = data as { errorSummary?: string; message?: string } | null;
      // Okta names *why* in `errorCauses` (the attribute a filter cannot use).
      // Validated with zod and bounded here, at the boundary; never logged.
      const errorCauses = oktaErrorCauses(data);
      return {
        success: false,
        error:
          errorBody?.errorSummary ||
          errorBody?.message ||
          `Request failed with status ${response.status}`,
        status: response.status,
        ...(errorCauses.length > 0 && { errorCauses }),
        data,
        // Carried on the failure arm too: a 429 is a non-ok response, and its
        // `x-rate-limit-reset` / `-remaining` are the only statement of when the
        // scheduler may come back.
        headers,
      };
    }

    return {
      success: true,
      data,
      headers,
      status: response.status,
    };
  } catch (error) {
    // Throws: a fetch rejection or a body read/parse failure; the message can echo the response, so none of it is logged. Fixed string only.
    log.error('makeApiRequest error');
    // The fetch never produced a response (offline, DNS, reset, CORS refusal),
    // so there is no HTTP status to report — stated explicitly, not omitted.
    return failure(error instanceof Error ? error.message : 'Unknown error', NO_HTTP_STATUS);
  }
}
