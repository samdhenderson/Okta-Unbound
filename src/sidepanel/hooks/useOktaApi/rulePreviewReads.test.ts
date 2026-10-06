/**
 * Tests for the request options the rule preview's reads schedule with.
 *
 * The user-search leg's query carries admin-typed condition values (a
 * department, an email), and Okta's `next` links echo it onto every page, so
 * every page of that leg must ask the request log to withhold its query
 * (`logQuery: false`). The roster legs carry only ids and keep today's logging.
 *
 * The transport is faked: `runOperation` runs each leg in turn, and
 * `makeApiRequest` answers from a URL-keyed table. Fixtures use fake
 * placeholders only.
 */
import { describe, it, expect, vi } from 'vitest';
import type { RequestResult } from '../../../shared/scheduler/types';
import type { MakeApiRequestOptions } from './core';
import {
  readRulePreviewInputs,
  userSearchUrl,
  groupRosterUrl,
  groupSearchUrl,
  isPathableGroupId,
} from './rulePreviewReads';
import { MAX_GROUPS_PER_NAME_SEARCH } from '../../../shared/rules/builder/preview/previewInputs';
import type { RulePreviewTransport } from './rulePreviewReads';

vi.mock('../fetchGroupRulesRequest', () => ({
  loadOrgRules: vi.fn(async () => ({ rules: [] })),
}));

const SEARCH = 'profile.department eq "Finance" and profile.email eq "user@example.com"';
const GROUP = '00gFAKEGROUP00000000';
const PAGE_TWO = `/api/v1/users?search=${encodeURIComponent(SEARCH)}&limit=200&after=00uFAKECURSOR`;

function user(id: string) {
  return {
    id,
    status: 'ACTIVE',
    profile: {
      login: 'user@example.com',
      email: 'user@example.com',
      firstName: 'A',
      lastName: 'B',
    },
  };
}

/** A transport whose search walk has two pages, recording every request's options. */
function fakeTransport() {
  const responses: Record<string, RequestResult> = {
    [userSearchUrl(SEARCH)]: {
      success: true,
      data: [user('00uFAKEUSER000000001')],
      headers: { link: `<https://example.okta.com${PAGE_TWO}>; rel="next"` },
    },
    [PAGE_TWO]: { success: true, data: [user('00uFAKEUSER000000002')], headers: {} },
    [groupRosterUrl(GROUP)]: { success: true, data: [], headers: {} },
  };
  const makeApiRequest = vi.fn(
    async (url: string, _options: MakeApiRequestOptions): Promise<RequestResult> =>
      responses[url] ?? { success: false, status: 404 },
  );
  const runOperation = (async (
    _name: string,
    items: unknown[],
    task: (item: unknown, index: number, planId?: string) => Promise<unknown>,
  ) => {
    for (const [index, item] of items.entries()) await task(item, index, 'plan-FAKE');
    return { cancelled: false };
  }) as unknown as RulePreviewTransport['runOperation'];
  return { makeApiRequest, runOperation };
}

describe('readRulePreviewInputs request options', () => {
  it('withholds the query of every user-search page from the request log', async () => {
    const api = fakeTransport();

    const reads = await readRulePreviewInputs(
      api,
      { search: SEARCH, rosterGroupIds: [] },
      { oktaOrigin: null },
    );

    // Both pages arrived, so the walk reached the next-link page.
    expect(reads.search?.rows).toHaveLength(2);
    const searchCalls = api.makeApiRequest.mock.calls.filter(([url]) =>
      url.startsWith('/api/v1/users?search='),
    );
    expect(searchCalls.map(([url]) => url)).toEqual([userSearchUrl(SEARCH), PAGE_TWO]);
    for (const [, options] of searchCalls) {
      expect(options.logQuery).toBe(false);
    }
  });

  it('leaves the roster leg on the default logging', async () => {
    const api = fakeTransport();

    await readRulePreviewInputs(
      api,
      { search: null, rosterGroupIds: [GROUP] },
      { oktaOrigin: null },
    );

    const rosterCalls = api.makeApiRequest.mock.calls.filter(
      ([url]) => url === groupRosterUrl(GROUP),
    );
    expect(rosterCalls).toHaveLength(1);
    expect(rosterCalls[0][1].logQuery).toBeUndefined();
  });

  it('runs group searches first, withholding their query, then walks every group found', async () => {
    const api = fakeTransport();
    const NAME_SEARCH = 'profile.name sw "Fake Fin"';
    const FOUND = '00gFAKEGROUP00000002';
    const groupRow = (id: string, name: string) => ({ id, profile: { name } });
    const responses: Record<string, RequestResult> = {
      [groupSearchUrl(NAME_SEARCH)]: {
        success: true,
        // A row whose id is not a group id cannot be walked: it is dropped.
        data: [groupRow(FOUND, 'Fake Finance'), groupRow('00uFAKEUSER000000009', 'Fake Fin x')],
        headers: {},
      },
      [groupRosterUrl(FOUND)]: { success: true, data: [user('00uFAKEUSER000000003')], headers: {} },
      [groupRosterUrl(GROUP)]: { success: true, data: [], headers: {} },
    };
    api.makeApiRequest.mockImplementation(
      async (url: string) => responses[url] ?? { success: false, status: 404 },
    );

    const reads = await readRulePreviewInputs(
      api,
      { search: null, rosterGroupIds: [GROUP, FOUND], groupNameSearches: [NAME_SEARCH] },
      { oktaOrigin: null },
    );

    const urls = api.makeApiRequest.mock.calls.map(([url]) => url);
    expect(urls[0]).toBe(groupSearchUrl(NAME_SEARCH));
    expect(api.makeApiRequest.mock.calls[0][1].logQuery).toBe(false);
    // The found group is walked once, though the plan also named it.
    expect(urls.filter((url) => url === groupRosterUrl(FOUND))).toHaveLength(1);
    expect(urls).not.toContain(groupRosterUrl('00uFAKEUSER000000009'));
    expect(reads.groupSearches.get(NAME_SEARCH)).toEqual({
      rows: [{ id: FOUND, name: 'Fake Finance' }],
      complete: false,
      overCap: false,
    });
    expect(reads.rosters.get(FOUND)?.rows).toHaveLength(1);
  });

  it('reads no roster of a name search that finds more groups than the cap', async () => {
    const api = fakeTransport();
    const NAME_SEARCH = 'profile.name sw "Fake"';
    const many = Array.from({ length: MAX_GROUPS_PER_NAME_SEARCH + 1 }, (_, i) => ({
      id: `00gFAKEGROUP${String(i).padStart(8, '0')}`,
      profile: { name: `Fake ${i}` },
    }));
    api.makeApiRequest.mockImplementation(async (url: string): Promise<RequestResult> =>
      url === groupSearchUrl(NAME_SEARCH)
        ? {
            success: true,
            data: many,
            // A further page exists, and must not be fetched past the cap.
            headers: {
              link: `<https://example.okta.com/api/v1/groups?limit=200&after=00gFAKECURSOR>; rel="next"`,
            },
          }
        : { success: true, data: [], headers: {} },
    );

    const reads = await readRulePreviewInputs(
      api,
      { search: null, rosterGroupIds: [], groupNameSearches: [NAME_SEARCH] },
      { oktaOrigin: null },
    );

    const urls = api.makeApiRequest.mock.calls.map(([url]) => url);
    expect(urls.filter((url) => url.startsWith('/api/v1/groups?'))).toEqual([
      groupSearchUrl(NAME_SEARCH),
    ]);
    expect(urls.some((url) => /\/api\/v1\/groups\/[^/]+\/users/.test(url))).toBe(false);
    expect(reads.groupSearches.get(NAME_SEARCH)).toEqual({
      rows: [],
      complete: false,
      overCap: true,
    });
  });

  it('does not start the second operation when asked to stop after the group searches', async () => {
    const api = fakeTransport();
    const runOperation = vi.fn(api.runOperation) as unknown as RulePreviewTransport['runOperation'];
    const NAME_SEARCH = 'profile.name eq "Fake Fin"';
    let stop = false;
    api.makeApiRequest.mockImplementation(async (url: string) => {
      // The stop arrives while the group search is in flight, after its only page.
      stop = true;
      return url === groupSearchUrl(NAME_SEARCH)
        ? { success: true, data: [{ id: GROUP, profile: { name: 'Fake Fin' } }], headers: {} }
        : { success: true, data: [], headers: {} };
    });

    const reads = await readRulePreviewInputs(
      { makeApiRequest: api.makeApiRequest, runOperation },
      { search: SEARCH, rosterGroupIds: [GROUP], groupNameSearches: [NAME_SEARCH] },
      { oktaOrigin: null, shouldStop: () => stop },
    );

    expect(reads.cancelled).toBe(true);
    expect(runOperation).toHaveBeenCalledTimes(1);
    expect(api.makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('never puts a malformed group id into a roster path', async () => {
    const api = fakeTransport();
    await readRulePreviewInputs(
      api,
      { search: null, rosterGroupIds: [GROUP, ` ${GROUP}`, '00uFAKEUSER000000001', '../x'] },
      { oktaOrigin: null },
    );
    const rosterUrls = api.makeApiRequest.mock.calls
      .map(([url]) => url)
      .filter((url) => url.startsWith('/api/v1/groups/'));
    expect(rosterUrls).toEqual([groupRosterUrl(GROUP)]);
  });

  it('accepts only a group id exactly as written', () => {
    expect(isPathableGroupId(GROUP)).toBe(true);
    expect(isPathableGroupId(` ${GROUP}`)).toBe(false);
    expect(isPathableGroupId('00uFAKEUSER000000001')).toBe(false);
  });
});
