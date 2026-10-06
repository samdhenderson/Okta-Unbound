/**
 * @module shared/utils/oktaPagination
 * @description The canonical Okta `Link`-header pagination module:
 * {@link parseNextLink}, the loop-guarded {@link nextPageUrl}, the standard
 * {@link OKTA_PAGE_SIZE}, and the {@link fetchAllPages} walk helper.
 *
 * Every pagination loop in the extension builds on this rather than
 * re-implementing the header parse or the `while (nextUrl)` walk.
 */

import type { z } from 'zod';
import { parseOktaList } from '../schemas/okta';

/**
 * The standard page size for Okta list endpoints (`?limit=200`) — the maximum
 * most collection endpoints accept, so a full walk issues the fewest requests.
 */
export const OKTA_PAGE_SIZE = 200;

/**
 * Extract the `rel="next"` pagination target from an Okta `Link` response header.
 *
 * @param linkHeader - Raw `Link` header value, possibly several comma-separated
 * links.
 * @returns The next page as an origin-relative `pathname + search`, or `null`
 * when there is none. Relative so a caller can re-issue it through
 * `CoreApi.makeApiRequest` without carrying the absolute Okta origin.
 */
export function parseNextLink(linkHeader?: string): string | null {
  if (!linkHeader) return null;

  const links = linkHeader.split(',');
  for (const link of links) {
    if (link.includes('rel="next"')) {
      const match = link.match(/<([^>]+)>/);
      if (match) {
        const fullUrl = new URL(match[1]);
        return fullUrl.pathname + fullUrl.search;
      }
    }
  }
  return null;
}

/**
 * Decide the next page URL for a `Link`-header pagination loop, guarding against
 * Okta returning a `rel="next"` link that would never terminate.
 *
 * Some Okta list endpoints hand back a `next` link on an empty or
 * self-referential final page, so a loop trusting the link alone pages forever.
 * This stops when there is no next link, when the page was empty, or when the
 * cursor did not advance.
 *
 * @param pageSize - Number of items the page returned.
 * @returns The next page URL, or `null` to stop paginating.
 */
export function nextPageUrl(
  currentUrl: string,
  linkHeader: string | undefined,
  pageSize: number,
): string | null {
  if (pageSize === 0) return null;
  const next = parseNextLink(linkHeader);
  if (!next || next === currentUrl) return null;
  return next;
}

/**
 * Every raw value a query parameter carries, in order, **without decoding it**.
 *
 * A hand-rolled scan rather than `URLSearchParams` so re-appending a value can
 * never re-encode an opaque Okta cursor (a `+` in a base64-ish `after` token
 * would decode to a space). Every occurrence is returned, because a parameter
 * may legitimately repeat (`?expand=stats&expand=app`).
 *
 * @returns The raw (still percent-encoded) values, `''` for a valueless
 * occurrence; `[]` when the parameter is absent.
 */
function rawQueryParamAll(url: string, name: string): string[] {
  const queryStart = url.indexOf('?');
  if (queryStart === -1) return [];

  const values: string[] = [];
  for (const pair of url.slice(queryStart + 1).split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = eq === -1 ? pair : pair.slice(0, eq);
    if (key === name) values.push(eq === -1 ? '' : pair.slice(eq + 1));
  }
  return values;
}

/**
 * Re-apply named query parameters that the first page carried but Okta dropped
 * from its `rel="next"` link — the admin console's private
 * `expand=group-rules`, for one, does not survive.
 *
 * Purely additive: a value already on `nextUrl` is left byte for byte, and a
 * value absent from `firstUrl` is not invented.
 *
 * **Repeats are handled per value, not per name.** Okta may echo one `expand`
 * and drop another, so comparing by name alone would lose the second embed on
 * every page after the first.
 *
 * @param firstUrl - The URL whose parameters are the source of truth.
 * @returns `nextUrl`, with any missing value of a named parameter appended.
 */
function preserveQueryParams(nextUrl: string, firstUrl: string, names: string[]): string {
  let result = nextUrl;
  for (const name of names) {
    const present = rawQueryParamAll(result, name);
    for (const value of rawQueryParamAll(firstUrl, name)) {
      if (present.includes(value)) continue;
      result += `${result.includes('?') ? '&' : '?'}${name}=${value}`;
      present.push(value);
    }
  }
  return result;
}

/**
 * The per-page transport result {@link fetchAllPages} consumes — a structural
 * subset of the scheduler's `RequestResult` (`shared/scheduler/types`) and the
 * content script's `ApiResponse`, so both transports plug in unchanged.
 */
export interface PaginatedPageResult {
  /** Whether the page request succeeded. */
  success: boolean;
  /** Raw response payload; expected to be the page's item array. */
  data?: unknown;
  /** Response headers (the `link` header drives pagination). */
  headers?: Record<string, string>;
  /** Transport/HTTP error message when `success` is `false`. */
  error?: string;
  /**
   * HTTP status of the page request, when the transport supplied one, or
   * `NO_HTTP_STATUS` when the request never produced a response. Optional, so a
   * caller that cares *why* a walk stopped treats an absent status as unknown,
   * never as success.
   */
  status?: number;
}

/**
 * Thrown by {@link fetchAllPages} when a page request fails, carrying the status
 * the failing {@link PaginatedPageResult} reported. Callers narrow on
 * `error instanceof PaginatedFetchError` rather than re-deriving a status from
 * the message string.
 */
export class PaginatedFetchError extends Error {
  /** The failing page's HTTP status, or `undefined` when none was reported. */
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'PaginatedFetchError';
    this.status = status;
  }
}

/** Options for {@link fetchAllPages}. */
export interface FetchAllPagesOptions<T> {
  /** Called after each page with that page's (validated) items and the running total. */
  onPage?: (items: T[], totalSoFar: number) => void;
  /** Called before each page request with the 1-based page number (progress messaging). */
  onBeforePage?: (pageNumber: number) => void;
  /**
   * Per-item zod schema applied to each page via `parseOktaList` — lenient, so
   * malformed rows are dropped and counted in a log warning, never thrown on.
   */
  schema?: z.ZodType<T, z.ZodTypeDef, unknown>;
  /**
   * Query parameter names that must survive onto every page, because Okta does
   * not always echo a first-page parameter into its `rel="next"` link. Opt-in:
   * omit it and the walk's URLs are byte-for-byte the ones Okta handed back.
   */
  preserveParams?: string[];
  /**
   * Called after each page with the URL the walk will fetch next, or `null` when
   * the page just handled was the last — so a caller that persists progress can
   * record a resume point without re-implementing the walk.
   */
  onCursor?: (nextUrl: string | null, pageNumber: number) => void;
  /**
   * Where {@link preserveParams} reads its values from, when that is not
   * `firstUrl`. A resumed walk starts at a cursor URL, so its parameters must
   * come from the canonical first URL — reading them from the cursor would
   * re-apply only what Okta already echoed. Defaults to `firstUrl`.
   */
  paramSource?: string;
  /** Hard cap on the number of pages fetched; unlimited when omitted. */
  maxPages?: number;
  /** Label for validation/log messages; defaults to the first URL's path (query stripped). */
  context?: string;
  /** Error message thrown for a failed page whose response carries no `error`. */
  errorMessage?: string;
  /**
   * `false` keeps no page once {@link onPage} has seen it, and the walk returns
   * `[]`. For a caller that reduces each page as it lands (the rule builder's
   * group-scoped preview), so a long walk never holds every validated row at
   * once. Defaults to `true`.
   */
  accumulate?: boolean;
}

/**
 * Fetch every page of an Okta list endpoint, following `Link` pagination with
 * the {@link nextPageUrl} guard so a misbehaving endpoint cannot loop forever.
 *
 * @param request - Issues one page request; its result is any
 * {@link PaginatedPageResult}-shaped object.
 * @param firstUrl - Origin-relative URL of the first page.
 * @returns All items accumulated across pages, validated when `schema` is given.
 * @throws {@link PaginatedFetchError} when any page returns `success: false`,
 * carrying the response's HTTP status so a caller can tell why the walk
 * stopped. Callers that prefer partial results accumulate via `onPage` and
 * catch.
 * @remarks The termination guard keys off the RAW page length, before schema
 * validation, so an all-malformed page still advances the cursor rather than
 * truncating the walk.
 */
export async function fetchAllPages<T = unknown>(
  request: (url: string) => Promise<PaginatedPageResult>,
  firstUrl: string,
  options: FetchAllPagesOptions<T> = {},
): Promise<T[]> {
  const { onPage, onBeforePage, onCursor, schema, maxPages, errorMessage, preserveParams } =
    options;
  const accumulate = options.accumulate ?? true;
  const paramSource = options.paramSource ?? firstUrl;
  const context = options.context ?? firstUrl.split('?')[0];
  const all: T[] = [];
  let seen = 0;
  let url: string | null = firstUrl;
  let pageCount = 0;

  while (url) {
    pageCount++;
    onBeforePage?.(pageCount);

    const response = await request(url);
    if (!response.success) {
      throw new PaginatedFetchError(
        response.error || errorMessage || `Paginated fetch failed (${context})`,
        response.status,
      );
    }

    const rawPageSize = Array.isArray(response.data) ? response.data.length : 0;
    const items: T[] = schema
      ? parseOktaList(schema, response.data, context)
      : ((Array.isArray(response.data) ? response.data : []) as T[]);
    seen += items.length;
    if (accumulate) all.push(...items);
    onPage?.(items, seen);

    if (maxPages !== undefined && pageCount >= maxPages) {
      // A capped walk stopped early by choice, not by exhaustion. Report no
      // cursor: the caller asked for N pages and got them.
      onCursor?.(null, pageCount);
      break;
    }

    const rawNext = nextPageUrl(url, response.headers?.link, rawPageSize);
    const next =
      rawNext !== null && preserveParams?.length
        ? preserveQueryParams(rawNext, paramSource, preserveParams)
        : rawNext;
    // Re-run the non-advancing-cursor guard against the *preserved* URL: once a
    // parameter is re-appended, a self-referential next link no longer equals
    // `url` inside `nextPageUrl`. A no-op when `preserveParams` is omitted.
    url = next === url ? null : next;
    // Reported after the guards, so the cursor a caller persists is the one the
    // walk will actually fetch — never a self-referential link it is rejecting.
    onCursor?.(url, pageCount);
  }

  return all;
}
