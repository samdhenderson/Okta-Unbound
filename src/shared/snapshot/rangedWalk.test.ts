/**
 * @module shared/snapshot/rangedWalk.test
 * @description Tests for the id-ranged walk.
 *
 * The transport is a fake Okta listing that honours `limit` and `after=` the
 * way the real one was measured to: `after` is exclusive, a `listed` listing
 * keeps an opaque stable order, and a `sorted` one compares ids as plain
 * strings and accepts a made-up, id-shaped cursor. The cases that matter are
 * coverage ones — every row read, whatever moved since the cuts were chosen.
 */
import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { PaginatedFetchError, type PaginatedPageResult } from '../utils/oktaPagination';
import {
  cutsBetween,
  rangesFromIds,
  RangeOrderError,
  walkRanges,
  type IdRange,
  type RangeOrder,
} from './rangedWalk';

const ORIGIN = 'https://example.okta.com';
const rowSchema = z.object({ id: z.string() }).passthrough();
type Row = z.infer<typeof rowSchema>;

/** An app-shaped id: the `0oa` prefix and 20 characters, ordered by `n`. */
const appId = (n: number): string => `0oa${String(n).padStart(4, '0')}${'x'.repeat(13)}`;

/** A group-shaped id whose string order has nothing to do with listing order. */
const groupId = (n: number): string =>
  `00g${String((n * 7919) % 10007).padStart(5, '0')}FAKE00000000`;

interface FakeListing {
  request: (url: string) => Promise<PaginatedPageResult>;
  urls: string[];
  /** Most requests ever in flight at once. */
  peak: () => number;
  /** Replace the listing's rows, as Okta would after an edit. */
  setRows: (rows: Row[]) => void;
}

/**
 * A fake Okta listing over `rows`, in the order given. `failOn` makes any URL
 * containing it answer 403.
 */
function fakeListing(
  initial: Row[],
  order: RangeOrder,
  options: { failOn?: string } = {},
): FakeListing {
  let rows = initial;
  const urls: string[] = [];
  let inFlight = 0;
  let peak = 0;
  const request = async (url: string): Promise<PaginatedPageResult> => {
    urls.push(url);
    inFlight++;
    peak = Math.max(peak, inFlight);
    // Yield, so concurrent requests genuinely overlap.
    await new Promise((resolve) => setTimeout(resolve, 0));
    inFlight--;
    if (options.failOn && url.includes(options.failOn)) {
      return { success: false, error: 'Forbidden', status: 403 };
    }
    const params = new URL(url, ORIGIN).searchParams;
    const limit = Number(params.get('limit'));
    const after = params.get('after');
    let start = 0;
    if (after !== null) {
      start =
        order === 'sorted'
          ? rows.findIndex((row) => row.id > after)
          : rows.findIndex((row) => row.id === after) + 1;
      if (start === -1) start = rows.length;
    }
    const page = rows.slice(start, start + limit);
    const more = start + limit < rows.length && page.length > 0;
    const last = page[page.length - 1];
    return {
      success: true,
      status: 200,
      data: page,
      headers: more
        ? { link: `<${ORIGIN}/api/v1/things?limit=${limit}&after=${last.id}>; rel="next"` }
        : {},
    };
  };
  return { request, urls, peak: () => peak, setRows: (next) => (rows = next) };
}

/** Walk and collect every id handed to `onRows`, duplicates included. */
async function collect(
  listing: FakeListing,
  order: RangeOrder,
  ranges: IdRange[],
  concurrency = 4,
): Promise<string[]> {
  const seen: string[] = [];
  await walkRanges<Row>({
    request: listing.request,
    baseUrl: '/api/v1/things',
    schema: rowSchema,
    context: 'GET /api/v1/things',
    order,
    ranges,
    concurrency,
    onRows: async (rows) => {
      for (const row of rows) seen.push(row.id);
    },
  });
  return seen;
}

describe('cutsBetween', () => {
  it('returns id-shaped cuts, ascending, strictly inside the interval', () => {
    const low = appId(10);
    const high = appId(9000);
    const cuts = cutsBetween(low, high, 4);
    expect(cuts).toHaveLength(3);
    for (const cut of cuts) {
      expect(cut).toHaveLength(low.length);
      expect(cut.startsWith('0oa')).toBe(true);
      expect(cut > low && cut < high).toBe(true);
    }
    expect([...cuts].sort()).toEqual(cuts);
  });

  it('divides up to the end of the id space when there is no upper bound', () => {
    const cuts = cutsBetween(appId(10), null, 3);
    expect(cuts).toHaveLength(2);
    expect(cuts.every((cut) => cut > appId(10))).toBe(true);
  });

  it('refuses an interval too narrow to hold a cut', () => {
    expect(cutsBetween(appId(10), appId(10).slice(0, -1) + 'y', 4)).toEqual([]);
  });
});

describe('rangesFromIds', () => {
  it('still asks an empty listing, which may have gained rows since', () => {
    expect(rangesFromIds([], 4, 30)).toEqual([
      { after: null, last: null, until: null, limit: 30, continueLimit: 30 },
    ]);
  });
});

describe('a listed walk', () => {
  const rows = Array.from({ length: 23 }, (_, n) => ({ id: groupId(n) }));
  const ids = rows.map((row) => row.id);

  it('reads every row exactly once, one request per range, when nothing moved', async () => {
    const listing = fakeListing(rows, 'listed');
    const ranges = rangesFromIds(ids, 4, 5);
    const seen = await collect(listing, 'listed', ranges);
    expect([...seen].sort()).toEqual([...ids].sort());
    expect(listing.urls).toHaveLength(ranges.length);
  });

  it('keeps several ranges in flight at once', async () => {
    const listing = fakeListing(rows, 'listed');
    await collect(listing, 'listed', rangesFromIds(ids, 4, 5));
    expect(listing.peak()).toBeGreaterThan(1);
  });

  it('reads a row added inside a range after the cuts were chosen', async () => {
    const listing = fakeListing(rows, 'listed');
    const ranges = rangesFromIds(ids, 4, 5);
    const added = { id: '00gADDEDFAKE0000000' };
    listing.setRows([...rows.slice(0, 3), added, ...rows.slice(3)]);
    const seen = await collect(listing, 'listed', ranges);
    expect(new Set(seen)).toEqual(new Set([...ids, added.id]));
  });

  it("reads past a range whose last row was deleted, up to the next range's first", async () => {
    const listing = fakeListing(rows, 'listed');
    const ranges = rangesFromIds(ids, 4, 5);
    const deleted = ranges[0].last as string;
    listing.setRows(rows.filter((row) => row.id !== deleted));
    const seen = await collect(listing, 'listed', ranges);
    expect(new Set(seen)).toEqual(new Set(ids.filter((id) => id !== deleted)));
  });

  it('rejects with the failing status once the ranges in flight settle', async () => {
    const listing = fakeListing(rows, 'listed', { failOn: `after=${ranges4()[1].after}` });
    const failure = await collect(listing, 'listed', ranges4()).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(PaginatedFetchError);
    expect((failure as PaginatedFetchError).status).toBe(403);
  });

  function ranges4(): IdRange[] {
    return rangesFromIds(ids, 4, 5);
  }
});

describe('a sorted walk', () => {
  const rows = Array.from({ length: 120 }, (_, n) => ({ id: appId(n * 50) }));
  const ids = rows.map((row) => row.id);
  const seed: IdRange = { after: null, last: null, until: null, limit: 10, continueLimit: 10 };

  it('splits one range with no stored ids across the idle seats, reading every row', async () => {
    const listing = fakeListing(rows, 'sorted');
    const seen = await collect(listing, 'sorted', [seed]);
    expect(new Set(seen)).toEqual(new Set(ids));
    expect(listing.peak()).toBeGreaterThan(1);
  });

  it('cuts at id-shaped made-up cursors, which Okta requires', async () => {
    const listing = fakeListing(rows, 'sorted');
    await collect(listing, 'sorted', [seed]);
    const cursors = listing.urls
      .map((url) => new URL(url, ORIGIN).searchParams.get('after'))
      .filter((after): after is string => after !== null);
    expect(cursors.some((after) => !ids.includes(after))).toBe(true);
    expect(cursors.every((after) => after.length === ids[0].length)).toBe(true);
  });

  it('still reads every row when the ids bunch into one corner of the id space', async () => {
    const bunched = Array.from({ length: 90 }, (_, n) => ({ id: appId(n) }));
    const listing = fakeListing(bunched, 'sorted');
    const seen = await collect(listing, 'sorted', [seed]);
    expect(new Set(seen)).toEqual(new Set(bunched.map((row) => row.id)));
  });

  it('throws rather than trusting cuts on a listing that is not ordered by id', async () => {
    const shuffled = [rows[5], rows[1], ...rows.slice(6)];
    const listing = fakeListing(shuffled, 'listed');
    const failure = await collect(listing, 'sorted', [seed]).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(RangeOrderError);
  });
});
