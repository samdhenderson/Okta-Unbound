/**
 * Guardrail: the group-source analysis must never fan out per member.
 *
 * `useGroupSource.analyzeMembers` answers "manual vs rule-managed" from one paginated
 * member listing and the org-wide rules payload, so its scheduler cost is
 * `ceil(N / OKTA_PAGE_SIZE)` plus a constant. This pins that shape.
 *
 * Counting happens at the scheduler/transport boundary — the
 * `chrome.runtime.sendMessage({ action: 'scheduleApiRequest' })` that
 * `coreApi.makeApiRequest` posts — not at `fetch`: bypassing the scheduler is itself
 * the violation, so a request that never reaches this mock is a bug, not a saving.
 *
 * The one sanctioned fan-out in the app, `MemberExplorer`'s MFA scan, is gated behind
 * a confirmation modal that states the cost. That is the bar any future fan-out clears;
 * nothing on this path may fan out silently.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useGroupSource } from './useGroupSource';
import { OKTA_PAGE_SIZE } from '../../shared/utils/oktaPagination';
import { setEntry, resetEntityCache } from '../cache/entityCache';
import { resetRuleWriteState } from './fetchGroupRulesRequest';
import type { GroupSummary, OktaGroupRule, OktaUser } from '../../shared/types';

const runtimeSendMessage = chrome.runtime.sendMessage as ReturnType<typeof vi.fn>;
const storageGet = chrome.storage.local.get as ReturnType<typeof vi.fn>;
const storageSet = chrome.storage.local.set as ReturnType<typeof vi.fn>;
const storageRemove = chrome.storage.local.remove as ReturnType<typeof vi.fn>;

const GROUP_ID = '00gFAKEGROUP1';
/** Obviously fake origin; only `pathname + search` is ever read back out of it. */
const FAKE_ORIGIN = 'https://okta-unbound-fake.example';
/**
 * The org the request tab is on. `useGroupSource` passes no origin, so the rules
 * source names the org from the tab its requests go through.
 */
const TAB_ORG_URL = 'https://example.okta.com/admin/group/00gFAKEGROUP1';

const group: GroupSummary = {
  id: GROUP_ID,
  name: 'Fake Engineering',
  type: 'OKTA_GROUP',
  memberCount: 0,
  hasRules: true,
  ruleCount: 1,
};

/** One feeding rule targeting the group — the whole org-wide rules payload. */
const feedingRule: OktaGroupRule = {
  id: '0prFAKERULE1',
  name: 'Engineering feeder',
  status: 'ACTIVE',
  type: 'group_rule',
  created: '2020-01-01T00:00:00.000Z',
  lastUpdated: '2024-01-01T00:00:00.000Z',
  conditions: {
    expression: { value: 'user.department == "Engineering"', type: 'urn:okta:expression:1.0' },
  },
  actions: { assignUserToGroups: { groupIds: [GROUP_ID] } },
};

/**
 * A schema-valid group member row.
 *
 * `status` is a literal rather than a widened `string` so the same fixture serves
 * both roles it plays here: a raw API payload, and a typed `OktaUser[]` handed
 * straight to `resummarize`.
 */
function makeMember(index: number): OktaUser {
  return {
    id: `00uFAKE${index}`,
    status: 'ACTIVE',
    profile: {
      login: `user${index}@example.com`,
      email: `user${index}@example.com`,
      firstName: 'Fake',
      lastName: `User${index}`,
      department: 'Engineering',
    },
  };
}

/** One page of members, with a `rel="next"` Link header while more remain. */
function memberPage(url: string, total: number) {
  const params = new URLSearchParams(url.split('?')[1] ?? '');
  const start = Number(params.get('after') ?? '0');
  const end = Math.min(start + OKTA_PAGE_SIZE, total);
  const data = [];
  for (let i = start; i < end; i++) data.push(makeMember(i));

  const headers: Record<string, string> = {};
  if (end < total) {
    headers.link =
      `<${FAKE_ORIGIN}/api/v1/groups/${GROUP_ID}/users` +
      `?limit=${OKTA_PAGE_SIZE}&after=${end}>; rel="next"`;
  }
  return { success: true, data, headers };
}

/**
 * Install a scheduler transport that serves the org rules listing and `memberCount`
 * members, plus the request tab's URL. The org rules are held in the entity cache
 * under the tab's org, so the tab must name a real Okta org: without one the source
 * shares nothing, and the count would describe a panel with no connected org.
 */
function installHarness(memberCount: number) {
  // Reset first: a test that runs two cycles must count each one on its own. That
  // includes the module-level entity cache, which banks the member walk under
  // `['groupMembers', groupId]`; the global `afterEach` only resets it between tests.
  resetEntityCache();
  resetRuleWriteState();
  (chrome.tabs as unknown as { get: unknown }).get = vi.fn(async () => ({ url: TAB_ORG_URL }));
  runtimeSendMessage.mockReset();
  storageGet.mockReset();
  storageSet.mockReset();
  storageRemove.mockReset();

  const storage = new Map<string, unknown>();
  storageGet.mockImplementation(async (key: string) =>
    storage.has(key) ? { [key]: storage.get(key) } : {},
  );
  storageSet.mockImplementation(async (items: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(items)) storage.set(key, value);
  });
  storageRemove.mockImplementation(async (key: string) => {
    storage.delete(key);
  });

  runtimeSendMessage.mockImplementation(async (message: { action?: string; endpoint?: string }) => {
    if (message?.action !== 'scheduleApiRequest') return { success: true };
    const endpoint = message.endpoint ?? '';
    if (endpoint.startsWith('/api/v1/groups/rules')) {
      return { success: true, data: [feedingRule], headers: {} };
    }
    if (endpoint.startsWith(`/api/v1/groups/${GROUP_ID}/users`)) {
      return memberPage(endpoint, memberCount);
    }
    throw new Error(`Unrouted test endpoint: ${endpoint}`);
  });
}

/** Every endpoint put on the scheduler, in call order. */
function scheduledEndpoints(): string[] {
  return runtimeSendMessage.mock.calls
    .filter((call) => call[0]?.action === 'scheduleApiRequest')
    .map((call) => String(call[0]?.endpoint ?? ''));
}

/**
 * Drive one full open → analyze cycle against a group of `memberCount` members.
 *
 * @returns Every endpoint scheduled across the whole cycle, in order.
 */
async function runOpenAndAnalyze(memberCount: number): Promise<string[]> {
  installHarness(memberCount);

  const { result } = renderHook(() => useGroupSource(1));

  await act(async () => {
    result.current.open(group);
  });
  await waitFor(() => expect(result.current.rulesStatus).toBe('done'));

  await act(async () => {
    result.current.analyzeMembers();
  });
  await waitFor(() => expect(result.current.memberStatus).toBe('done'));

  expect(result.current.breakdown?.total).toBe(memberCount);
  return scheduledEndpoints();
}

/**
 * The non-member term. `open()` finds no completed snapshot and issues one paginated
 * org-wide rules listing, held under the org's key; `analyzeMembers()` reads that held
 * walk for zero requests. One per cycle, whatever N is.
 */
const RULES_LISTING_REQUESTS = 1;

beforeEach(() => {
  runtimeSendMessage.mockReset();
  storageGet.mockReset();
  storageSet.mockReset();
  storageRemove.mockReset();
  // A 2000-member walk emits several debug lines per member; silence the dev-only
  // levels so the run stays readable. warn and error still surface.
  vi.spyOn(console, 'debug').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (chrome.tabs as unknown as { get?: unknown }).get;
});

describe('useGroupSource scheduler cost', () => {
  it.each([50, 500, 2000])(
    'costs ceil(N/200) member pages plus a constant rules read for N=%i members',
    async (memberCount) => {
      const endpoints = await runOpenAndAnalyze(memberCount);

      const memberPages = endpoints.filter((e) => e.startsWith(`/api/v1/groups/${GROUP_ID}/users`));
      const rulesListings = endpoints.filter((e) => e.startsWith('/api/v1/groups/rules'));

      expect(memberPages).toHaveLength(Math.ceil(memberCount / OKTA_PAGE_SIZE));
      expect(rulesListings).toHaveLength(RULES_LISTING_REQUESTS);
      expect(endpoints).toHaveLength(
        Math.ceil(memberCount / OKTA_PAGE_SIZE) + RULES_LISTING_REQUESTS,
      );
    },
  );

  // The load-bearing assertion: only a term that grows with N can break it.
  it('scales ONLY with the member page count — the non-member term is constant in N', async () => {
    const small = (await runOpenAndAnalyze(50)).length;
    const large = (await runOpenAndAnalyze(2000)).length;

    expect(large - small).toBe(Math.ceil(2000 / OKTA_PAGE_SIZE) - Math.ceil(50 / OKTA_PAGE_SIZE));
  });

  it.each([50, 500, 2000])(
    'never issues a per-member /api/v1/users/{id} request for N=%i members',
    async (memberCount) => {
      const endpoints = await runOpenAndAnalyze(memberCount);

      // The fan-out shape: one GET per member. It must never appear on this path.
      expect(endpoints.filter((e) => /^\/api\/v1\/users\//.test(e))).toEqual([]);
    },
  );
});

/**
 * Drive open → analyze against the harness already installed by the caller, so a
 * test can seed the entity cache (or fire two analyses) in between.
 *
 * @param onOpened - Optional hook run after `open()` settles and before the
 *   analysis, used by the de-duplication case to fire two analyses at once.
 * @returns The rendered hook result, once `memberStatus` is `done`.
 */
async function openAndAnalyze(
  onOpened?: (analyze: () => void) => void,
): Promise<ReturnType<typeof renderHook<ReturnType<typeof useGroupSource>, unknown>>['result']> {
  const { result } = renderHook(() => useGroupSource(1));

  await act(async () => {
    result.current.open(group);
  });
  await waitFor(() => expect(result.current.rulesStatus).toBe('done'));

  await act(async () => {
    if (onOpened) onOpened(result.current.analyzeMembers);
    else result.current.analyzeMembers();
  });
  await waitFor(() => expect(result.current.memberStatus).toBe('done'));

  return result;
}

/** Every member-listing endpoint scheduled so far. */
function memberPageEndpoints(): string[] {
  return scheduledEndpoints().filter((e) => e.startsWith(`/api/v1/groups/${GROUP_ID}/users`));
}

describe('useGroupSource entity-cache reuse', () => {
  const MEMBER_COUNT = 500;

  it('costs ZERO member requests when ["groupMembers", id] is already banked', async () => {
    installHarness(MEMBER_COUNT);
    // Bank the member list exactly as an earlier consumer would, under the same key
    // and shape. Re-opening the analysis must then read memory, not re-walk the pages.
    const banked = Array.from({ length: MEMBER_COUNT }, (_, i) => makeMember(i));
    setEntry(['groupMembers', GROUP_ID], banked);

    const result = await openAndAnalyze();

    expect(result.current.breakdown?.total).toBe(MEMBER_COUNT);
    // The member walk contributes nothing; only the rules read remains.
    expect(memberPageEndpoints()).toEqual([]);
    expect(scheduledEndpoints()).toHaveLength(RULES_LISTING_REQUESTS);
  });

  it('coalesces two concurrent analyses of the same group onto ONE member walk', async () => {
    installHarness(MEMBER_COUNT);

    const result = await openAndAnalyze((analyze) => {
      // Both start before either resolves: `getOrFetch` must hand the second
      // caller the first one's in-flight promise rather than start a second walk.
      analyze();
      analyze();
    });

    expect(result.current.breakdown?.total).toBe(MEMBER_COUNT);
    expect(memberPageEndpoints()).toHaveLength(Math.ceil(MEMBER_COUNT / OKTA_PAGE_SIZE));
  });
});

/**
 * `resummarize` corrects the split after a membership write without touching Okta,
 * which is why it can be called on every add/remove. `breakdown` is React state, so the
 * cache invalidation that rides a write only fixes the *next* read.
 */
describe('useGroupSource.resummarize', () => {
  it('re-splits a changed roster without scheduling a single request', async () => {
    installHarness(3);
    const { result } = renderHook(() => useGroupSource(1));

    await act(async () => {
      result.current.open(group);
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
    await act(async () => {
      result.current.analyzeMembers();
    });
    await waitFor(() => expect(result.current.memberStatus).toBe('done'));
    expect(result.current.breakdown?.total).toBe(3);
    // The per-member index rides the same analysis. It reads Okta's attribution
    // back out of the already-cached roster, so it costs no request of its own.
    expect(result.current.memberSourceIndex?.byUserId.size).toBe(3);

    const before = scheduledEndpoints().length;

    // One member removed, as the Members section would report it.
    await act(async () => {
      result.current.resummarize([makeMember(0), makeMember(1)]);
    });

    expect(result.current.breakdown?.total).toBe(2);
    // The index has to move with the meter: the Members list filters through it,
    // and a stale one would offer rows for people no longer in the group.
    expect(result.current.memberSourceIndex?.byUserId.size).toBe(2);
    expect(scheduledEndpoints()).toHaveLength(before);
  });

  it('is a no-op before an analysis has run, since there is no split to correct', async () => {
    installHarness(3);
    const { result } = renderHook(() => useGroupSource(1));

    await act(async () => {
      result.current.open(group);
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));

    await act(async () => {
      result.current.resummarize([makeMember(0)]);
    });

    expect(result.current.breakdown).toBeNull();
    expect(result.current.memberStatus).toBe('idle');
  });
});

describe('useGroupSource rules reads on open', () => {
  it('issues exactly one rules walk when open and analysis ask at once on a cold org', async () => {
    // Before one shared source, the open's rules read and the analysis's each
    // walked a cold org themselves: two listings per group open. The rules
    // listing is held open here so the analysis asks while the open's read is
    // still in flight.
    installHarness(50);
    const serve = runtimeSendMessage.getMockImplementation() as (message: unknown) => unknown;
    let releaseRules: () => void = () => {};
    const rulesHeld = new Promise<void>((resolve) => {
      releaseRules = resolve;
    });
    runtimeSendMessage.mockImplementation(async (message: { endpoint?: string }) => {
      if (message?.endpoint?.startsWith('/api/v1/groups/rules')) await rulesHeld;
      return serve(message);
    });
    const { result } = renderHook(() => useGroupSource(1));

    await act(async () => {
      result.current.open(group);
    });
    await act(async () => {
      result.current.analyzeMembers();
    });
    releaseRules();
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
    await waitFor(() => expect(result.current.memberStatus).toBe('done'));

    expect(scheduledEndpoints().filter((e) => e.startsWith('/api/v1/groups/rules'))).toHaveLength(
      1,
    );
  });
});
