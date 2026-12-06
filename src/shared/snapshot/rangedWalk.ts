/**
 * @module shared/snapshot/rangedWalk
 * @description Walk one Okta listing as several id-ranges at once. Reach for it when a
 * listing's cost is per row on Okta's side, so a single `Link`-header chain is the whole
 * wall-clock.
 *
 * @remarks
 * - A `Link`-header walk is a chain: each page's URL comes from the page before, so it can
 *   never overlap with itself. For a listing whose cost is per row on Okta's side
 *   (`expand=stats` on groups, ~11ms a group; the apps listing itself, ~19ms an app), that
 *   chain is the whole wall-clock. Okta accepts any id as an `after=` cursor and works
 *   concurrent requests in parallel, so the listing is cut into ranges at known ids and each
 *   range is its own chain.
 * - Coverage never depends on where the cuts fall. A range keeps paging until it sees its own
 *   last id, the next range's first id, or the end of the listing, so a row added or removed
 *   since the cuts were chosen moves where a range stops, never whether a row is read.
 * - Overlap is harmless because rows are keyed by id downstream, so every uncertainty resolves
 *   towards reading more.
 * - `listed` order: Okta's order is stable but opaque (groups). Cuts are real ids from a prior
 *   cheap listing, and nothing is inferred about ids in between.
 * - `sorted` order: the listing is ordered by plain string comparison of `id` (apps). Cuts may
 *   be made-up ids between two real ones, which lets a range with no stored ids split itself
 *   across idle seats. Every page is checked against that claim, and a page that breaks it
 *   throws {@link RangeOrderError} so the caller can fall back to a serial walk.
 * - Owns no transport and no store: the page request and the row sink are injected, as
 *   `shared/snapshot/snapshotSync` injects them.
 */

import type { z } from 'zod';
import { parseOktaList } from '../schemas/okta';
import {
  nextPageUrl,
  PaginatedFetchError,
  type PaginatedPageResult,
} from '../utils/oktaPagination';
import { runBatch } from '../scheduler/runBatch';

/** One page request; the background routes it through the scheduler. */
export type RangePageRequest = (url: string) => Promise<PaginatedPageResult>;

/** How the listing orders its rows: `listed` is stable but opaque, `sorted` is by `id`. */
export type RangeOrder = 'listed' | 'sorted';

/** One range of the listing, walked as its own `after=` chain. */
export interface IdRange {
  /** The id this range starts after; `null` for the start of the listing. */
  after: string | null;
  /**
   * The last id known to belong to this range, when the cut came from real
   * ids. Seeing it ends the range without a further request.
   */
  last: string | null;
  /** The first id of the next range; `null` when this range runs to the end. */
  until: string | null;
  /** Page size of the range's first request, sized to the range when known. */
  limit: number;
  /** Page size of every later request in this range. */
  continueLimit: number;
}

/** Inputs to {@link walkRanges}. */
export interface WalkRangesOptions<T> {
  /** Issues one page request. */
  request: RangePageRequest;
  /**
   * The listing's path and any fixed parameters (`/api/v1/groups?expand=stats`),
   * without `limit` or `after`, which each request appends.
   */
  baseUrl: string;
  /** Per-row boundary schema; malformed rows drop leniently. */
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  /** Label for validation and log messages. */
  context: string;
  order: RangeOrder;
  /** The starting cuts. More appear only for a `sorted` listing, by splitting. */
  ranges: IdRange[];
  /** Ranges in flight at once; the scheduler's per-bucket seat count. */
  concurrency: number;
  /** Receives each page's validated rows; awaited before the range continues. */
  onRows: (rows: T[]) => Promise<void>;
}

/**
 * Thrown when a `sorted` walk receives a page that is not in ascending id order,
 * or that starts at or before its cursor. The org does not order this listing
 * the way the made-up cuts assumed, so nothing the walk concluded about
 * coverage holds.
 */
export class RangeOrderError extends Error {
  constructor(context: string) {
    super(`Listing is not ordered by id (${context})`);
    this.name = 'RangeOrderError';
  }
}

/**
 * The characters an Okta id is built from, in the order plain string
 * comparison puts them: digits, then upper case, then lower case.
 */
const ID_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/**
 * How many characters after the shared prefix a made-up cut is computed over.
 * 62⁸ stays inside `Number.MAX_SAFE_INTEGER`, and eight characters separate any
 * two ranges worth splitting.
 */
const CUT_WIDTH = 8;

/** The fixed type prefix every id in a listing shares (`0oa` for apps). */
const ID_PREFIX_LENGTH = 3;

/**
 * The value of an id's {@link CUT_WIDTH} characters after its prefix, read as a
 * base-62 number in string-comparison order.
 *
 * @returns `null` when a character falls outside {@link ID_ALPHABET}.
 */
function cutValue(id: string): number | null {
  let value = 0;
  for (let i = 0; i < CUT_WIDTH; i++) {
    const char = id[ID_PREFIX_LENGTH + i];
    const digit = char === undefined ? 0 : ID_ALPHABET.indexOf(char);
    if (digit === -1) return null;
    value = value * ID_ALPHABET.length + digit;
  }
  return value;
}

/** Write `value` back as {@link CUT_WIDTH} id characters. */
function cutDigits(value: number): string {
  let digits = '';
  let rest = value;
  for (let i = 0; i < CUT_WIDTH; i++) {
    digits = ID_ALPHABET[rest % ID_ALPHABET.length] + digits;
    rest = Math.floor(rest / ID_ALPHABET.length);
  }
  return digits;
}

/**
 * Made-up ids that divide the open interval `(low, high)` into `parts` pieces.
 * Each is shaped like `low` (same prefix, same length, padded with `0`)
 * because Okta refuses an `after=` cursor that is not id-shaped.
 *
 * @param high - The upper bound, or `null` for the end of the id space.
 * @returns Strictly ascending cuts, each `> low` and `< high`; fewer than
 * `parts - 1` (possibly none) when the interval is too narrow to divide.
 */
export function cutsBetween(low: string, high: string | null, parts: number): string[] {
  const prefix = low.slice(0, ID_PREFIX_LENGTH);
  if (low.length <= ID_PREFIX_LENGTH + CUT_WIDTH) return [];
  if (high !== null && (high.length !== low.length || !high.startsWith(prefix))) return [];
  const from = cutValue(low);
  const to = high === null ? ID_ALPHABET.length ** CUT_WIDTH : cutValue(high);
  if (from === null || to === null) return [];

  const padding = '0'.repeat(low.length - ID_PREFIX_LENGTH - CUT_WIDTH);
  const cuts: string[] = [];
  for (let part = 1; part < parts; part++) {
    const value = Math.floor(from + ((to - from) * part) / parts);
    // `from` itself would restart the range at `low`; a repeat would be a
    // zero-width range. Both are skipped rather than issued.
    if (value <= from || value >= to) continue;
    const cut = prefix + cutDigits(value) + padding;
    if (cut !== cuts[cuts.length - 1]) cuts.push(cut);
  }
  return cuts;
}

/**
 * Cut an ordered list of real ids into `count` contiguous ranges of near-equal
 * size, each first page sized to hold its whole range.
 *
 * @param continueLimit - Page size once a range has read past what it expected
 * (rows added since `ids` was read).
 */
export function rangesFromIds(ids: string[], count: number, continueLimit: number): IdRange[] {
  if (ids.length === 0) {
    // An empty listing still has to be asked: it may have gained rows since.
    return [{ after: null, last: null, until: null, limit: continueLimit, continueLimit }];
  }
  const size = Math.ceil(ids.length / Math.max(1, Math.min(count, ids.length)));
  const ranges: IdRange[] = [];
  for (let start = 0; start < ids.length; start += size) {
    const end = Math.min(start + size, ids.length);
    ranges.push({
      after: start === 0 ? null : ids[start - 1],
      last: ids[end - 1],
      until: end < ids.length ? ids[end] : null,
      limit: end - start,
      continueLimit,
    });
  }
  return ranges;
}

/** The `id` of a raw row, when it has a string one. */
function rawId(row: unknown): string | null {
  if (typeof row !== 'object' || row === null) return null;
  const id = (row as { id?: unknown }).id;
  return typeof id === 'string' && id !== '' ? id : null;
}

/** A page URL for one range request. */
function pageUrl(baseUrl: string, limit: number, after: string | null): string {
  const separator = baseUrl.includes('?') ? '&' : '?';
  const cursor = after === null ? '' : `&after=${encodeURIComponent(after)}`;
  return `${baseUrl}${separator}limit=${limit}${cursor}`;
}

/**
 * Walk every range to completion, `concurrency` at a time.
 *
 * For a `sorted` listing a range that comes back full while seats sit idle
 * splits what is left of it with {@link cutsBetween} and hands the pieces to
 * those seats, so a range that turns out to hold most of the listing does not
 * walk it alone.
 *
 * @returns Once every range has ended.
 * @throws {@link PaginatedFetchError} for the first failed page, after the
 * ranges in flight settle and no new range starts; {@link RangeOrderError}
 * when a `sorted` listing breaks its ordering. Rows already handed to `onRows`
 * stay handed; whether they count as a complete walk is the caller's call.
 */
export async function walkRanges<T>(options: WalkRangesOptions<T>): Promise<void> {
  const { request, baseUrl, schema, context, order, concurrency, onRows } = options;

  const queue: IdRange[] = [...options.ranges];
  let running = 0;
  let failure: unknown = null;
  // Seats with nothing to do park here until a range is queued or the walk ends.
  const parked: Array<() => void> = [];
  const wake = (): void => {
    for (const resume of parked.splice(0)) resume();
  };

  /** The next range for a seat, or `null` once nothing is left and nothing can appear. */
  async function take(): Promise<IdRange | null> {
    for (;;) {
      if (failure !== null) return null;
      const range = queue.shift();
      if (range) {
        running++;
        return range;
      }
      // A running range may still split and queue work, so an idle seat waits
      // for it rather than leaving; only an empty queue with nothing running ends.
      if (running === 0) return null;
      await new Promise<void>((resume) => parked.push(resume));
    }
  }

  async function walkOne(range: IdRange): Promise<void> {
    let { after, last, until } = range;
    let limit = range.limit;
    for (;;) {
      const url = pageUrl(baseUrl, limit, after);
      const response = await request(url);
      if (!response.success) {
        throw new PaginatedFetchError(
          response.error || `Ranged walk failed (${context})`,
          response.status,
        );
      }
      const raw: unknown[] = Array.isArray(response.data) ? response.data : [];
      const ids = raw.map(rawId).filter((id): id is string => id !== null);

      if (order === 'sorted') {
        let previous = after;
        for (const id of ids) {
          if (previous !== null && id <= previous) throw new RangeOrderError(context);
          previous = id;
        }
      }

      await onRows(parseOktaList(schema, response.data, context));

      // The end of the listing, by Okta's own word: no `next` link, an empty
      // page, or one that would not advance. A short page alone is not the end —
      // Okta may cap `limit` below what was asked.
      if (nextPageUrl(url, response.headers?.link, raw.length) === null) return;
      if (last !== null && ids.includes(last)) return;
      if (until !== null && ids.includes(until)) return;
      const bound = until;
      if (order === 'sorted' && bound !== null && ids.some((id) => id >= bound)) return;

      const tail = ids[ids.length - 1];
      // Every row was malformed and keyless: no cursor to continue from, so the
      // range cannot be finished honestly.
      if (tail === undefined)
        throw new PaginatedFetchError(`Ranged walk lost its cursor (${context})`);
      after = tail;
      limit = range.continueLimit;

      if (order === 'sorted' && parked.length > 0) {
        const cuts = cutsBetween(tail, until, parked.length + 1);
        if (cuts.length > 0) {
          const bounds = [...cuts, until];
          for (let i = 0; i < cuts.length; i++) {
            queue.push({
              after: cuts[i],
              last: null,
              until: bounds[i + 1],
              limit,
              continueLimit: limit,
            });
          }
          // This seat keeps the first piece; the cut is now its upper bound.
          until = cuts[0];
          last = null;
          wake();
        }
      }
    }
  }

  // `runBatch` supplies the seats; the work queue behind them can grow, which a
  // fixed item list cannot express.
  await runBatch(
    Array.from({ length: Math.max(1, concurrency) }, (_, seat) => seat),
    async () => {
      for (;;) {
        const range = await take();
        if (range === null) return;
        try {
          await walkOne(range);
        } catch (error) {
          failure ??= error;
        } finally {
          running--;
          wake();
        }
      }
    },
    { concurrency: Math.max(1, concurrency) },
  );

  if (failure !== null) throw failure;
}
