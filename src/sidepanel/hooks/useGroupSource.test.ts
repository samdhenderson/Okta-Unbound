/**
 * `useGroupSource` guard branches: the stale-run checks that keep a superseded
 * load from writing state, and `resummarize`'s no-open-group short circuit.
 *
 * Both loads are fire-and-forget promises that can settle after the user has
 * moved on. `runIdRef` makes that safe — `open` and `close` bump it, and every
 * continuation compares the id it captured — and this file pins both sides of
 * each comparison. Mocked at the `useOktaApi` facade, with the loads handed out
 * as deferreds so a test can time each settlement against `open`/`close`.
 * Request cost lives in `useGroupSource.requestCount.test.ts`.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { FormattedRule, GroupSummary, OktaUser } from '../../shared/types';

const api = vi.hoisted(() => ({
  getGroupRulesForGroup: vi.fn(),
  getAllGroupMembers: vi.fn(),
}));

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => api,
}));

// Pass-through: the real classifier runs, and the streamed-pages cases can see
// whether (and on what) it was called.
vi.mock('../../shared/membership/groupSource', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../shared/membership/groupSource')>();
  return { ...actual, summarizeMemberSources: vi.fn(actual.summarizeMemberSources) };
});

import { useGroupSource } from './useGroupSource';
import { summarizeMemberSources } from '../../shared/membership/groupSource';
import { invalidate, peekEntry, resetEntityCache, setEntry } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import { OktaRequestError } from '../../shared/scheduler/requestResult';
import { PaginatedFetchError } from '../../shared/utils/oktaPagination';

/** A promise plus the handles to settle it later, from the test body. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeGroup(id: string, name: string): GroupSummary {
  return { id, name, type: 'OKTA_GROUP', memberCount: 0, hasRules: true, ruleCount: 1 };
}

const groupA = makeGroup('00gFAKEGROUPA', 'Fake Engineering');
const groupB = makeGroup('00gFAKEGROUPB', 'Fake Support');

function makeRule(id: string, name: string): FormattedRule {
  return {
    id,
    name,
    status: 'ACTIVE',
    condition: 'department equals Engineering',
    conditionExpression: 'user.department == "Engineering"',
    groupIds: [groupA.id, groupB.id],
    userAttributes: ['department'],
    created: '2020-01-01T00:00:00.000Z',
    lastUpdated: '2024-01-01T00:00:00.000Z',
  };
}

const ruleA = makeRule('0prFAKERULEA', 'Engineering feeder');
const ruleB = makeRule('0prFAKERULEB', 'Support feeder');

function makeMember(index: number): OktaUser {
  return {
    id: `00uFAKE${index}`,
    status: 'ACTIVE',
    profile: {
      login: `user${index}@example.com`,
      email: `user${index}@example.com`,
      firstName: 'Fake',
      lastName: `User${index}`,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // log.error routes to console.error; the failure cases below expect it.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'debug').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

/*
  RETARGETED. These two used to spell out a five-field projection, because
  `FeedingRule` was a narrowing of `FormattedRule` that dropped `condition`,
  `groupIds`, `created` and `lastUpdated`. `getGroupRulesForGroup` always returned
  the full rule, and the Group Detail Rules tab now renders it, so the hook passes
  it through untouched. Same property — which run's rules were applied — asserted
  against the whole rule instead of a hand-copied subset, which is strictly the
  stronger check: a dropped field now fails here.
*/
describe('useGroupSource.open — stale-run guard on the rules load', () => {
  it('applies the rules of the run that is still current', async () => {
    api.getGroupRulesForGroup.mockResolvedValue([ruleA]);

    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupA);
    });

    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
    expect(result.current.feedingRules).toEqual([ruleA]);
    expect(result.current.rulesFailure).toBeNull();
  });

  it('drops the rules of a run superseded by reopening for another group', async () => {
    const first = deferred<FormattedRule[]>();
    const second = deferred<FormattedRule[]>();
    api.getGroupRulesForGroup
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupA);
    });
    await act(async () => {
      result.current.open(groupB);
    });

    // Group A's load lands late. It belongs to a run the user has left.
    await act(async () => {
      first.resolve([ruleA]);
      await first.promise;
    });

    expect(result.current.group).toEqual(groupB);
    expect(result.current.feedingRules).toEqual([]);
    expect(result.current.rulesStatus).toBe('loading');

    // The run that IS current still lands normally afterwards.
    await act(async () => {
      second.resolve([ruleB]);
      await second.promise;
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
    expect(result.current.feedingRules).toEqual([ruleB]);
  });

  it('surfaces a rules failure from the current run', async () => {
    api.getGroupRulesForGroup.mockRejectedValue(new OktaRequestError(503, 'Okta said no'));

    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupA);
    });

    await waitFor(() => expect(result.current.rulesStatus).toBe('error'));
    expect(result.current.rulesFailure).toEqual({ code: 'server', status: 503 });
  });

  it('falls back to a generic message when the rejection is not an Error', async () => {
    api.getGroupRulesForGroup.mockRejectedValue('not-an-error');

    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupA);
    });

    await waitFor(() => expect(result.current.rulesStatus).toBe('error'));
    expect(result.current.rulesFailure).toEqual({ code: 'unreported' });
  });

  it('swallows a rules failure that belongs to a superseded run', async () => {
    const first = deferred<FormattedRule[]>();
    const second = deferred<FormattedRule[]>();
    api.getGroupRulesForGroup
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupA);
    });
    await act(async () => {
      result.current.open(groupB);
    });

    await act(async () => {
      first.reject(new OktaRequestError(503, 'Okta said no'));
      await first.promise.catch(() => {});
    });

    // The abandoned run must not paint an error over the run in progress.
    expect(result.current.rulesFailure).toBeNull();
    expect(result.current.rulesStatus).toBe('loading');

    await act(async () => {
      second.resolve([ruleB]);
      await second.promise;
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
    expect(result.current.rulesFailure).toBeNull();
  });
});

describe('useGroupSource.analyzeMembers — stale-run guard on the member analysis', () => {
  /** Open `groupA` with one feeding rule and wait for the rules load to settle. */
  async function openGroupA() {
    api.getGroupRulesForGroup.mockResolvedValue([ruleA]);
    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupA);
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
    return result;
  }

  it('drops a member analysis that lands after the insight was closed', async () => {
    const members = deferred<OktaUser[]>();
    api.getAllGroupMembers.mockReturnValue(members.promise);

    const result = await openGroupA();
    await act(async () => {
      result.current.analyzeMembers();
    });
    expect(result.current.memberStatus).toBe('loading');

    // The user closes the insight while the member walk is still in flight.
    await act(async () => {
      result.current.close();
    });

    await act(async () => {
      members.resolve([makeMember(0), makeMember(1)]);
      await members.promise;
    });

    expect(result.current.breakdown).toBeNull();
    expect(result.current.memberStatus).toBe('idle');
  });

  it('surfaces a member-analysis failure from the current run', async () => {
    api.getAllGroupMembers.mockRejectedValue(new PaginatedFetchError('Member walk failed', 429));

    const result = await openGroupA();
    await act(async () => {
      result.current.analyzeMembers();
    });

    await waitFor(() => expect(result.current.memberStatus).toBe('error'));
    expect(result.current.memberFailure).toEqual({ code: 'rate-limited' });
    expect(result.current.breakdown).toBeNull();
  });

  it('keeps a rules failure that is still true when a member failure lands after it', async () => {
    api.getGroupRulesForGroup.mockRejectedValueOnce(new OktaRequestError(500, 'Rules read failed'));
    api.getGroupRulesForGroup.mockResolvedValue([ruleA]);
    api.getAllGroupMembers.mockRejectedValue(new PaginatedFetchError('Member walk failed', 429));

    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupA);
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('error'));

    await act(async () => {
      result.current.analyzeMembers();
    });
    await waitFor(() => expect(result.current.memberStatus).toBe('error'));

    expect(result.current.rulesFailure).toEqual({ code: 'server', status: 500 });
    expect(result.current.memberFailure).toEqual({ code: 'rate-limited' });
  });

  it('falls back to a generic message when the rejection is not an Error', async () => {
    api.getAllGroupMembers.mockRejectedValue('not-an-error');

    const result = await openGroupA();
    await act(async () => {
      result.current.analyzeMembers();
    });

    await waitFor(() => expect(result.current.memberStatus).toBe('error'));
    expect(result.current.memberFailure).toEqual({ code: 'unreported' });
  });

  it('does nothing when no group is open', async () => {
    // No tab id either — the hook is mounted before a tab is connected.
    const { result } = renderHook(() => useGroupSource());

    await act(async () => {
      result.current.analyzeMembers();
    });

    expect(api.getAllGroupMembers).not.toHaveBeenCalled();
    expect(result.current.memberStatus).toBe('idle');
  });

  it('swallows a member-analysis failure that lands after close', async () => {
    const members = deferred<OktaUser[]>();
    api.getAllGroupMembers.mockReturnValue(members.promise);

    const result = await openGroupA();
    await act(async () => {
      result.current.analyzeMembers();
    });
    await act(async () => {
      result.current.close();
    });

    await act(async () => {
      members.reject(new PaginatedFetchError('Member walk failed', 429));
      await members.promise.catch(() => {});
    });

    expect(result.current.memberFailure).toBeNull();
    expect(result.current.memberStatus).toBe('idle');
  });
});

/**
 * `resummarize` guards on `!group || !rules`; `close()` clears both at once, so
 * `!group` is what lets the body read `group.id` without a null check. This is
 * the post-close half; `useGroupSource.requestCount.test.ts` covers the
 * never-analyzed half and the pass-through case.
 */
describe('useGroupSource.resummarize — nothing to summarise against', () => {
  it('is a no-op once the insight has been closed', async () => {
    api.getGroupRulesForGroup.mockResolvedValue([ruleA]);
    api.getAllGroupMembers.mockResolvedValue([makeMember(0), makeMember(1)]);

    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupA);
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
    await act(async () => {
      result.current.analyzeMembers();
    });
    await waitFor(() => expect(result.current.memberStatus).toBe('done'));
    expect(result.current.breakdown?.total).toBe(2);

    await act(async () => {
      result.current.close();
    });

    // A membership write can report a fresh roster after the view is gone; with
    // no group in hand there is nothing to summarise against.
    await act(async () => {
      result.current.resummarize([makeMember(0)]);
    });

    expect(result.current.group).toBeNull();
    expect(result.current.breakdown).toBeNull();
  });
});

/**
 * `refreshRules` is the rules-only reload (`I-032`): `open`, the only other
 * reload, would discard a member walk the admin already paid for. These pin both
 * halves — the rules do change, and the analysis does not.
 */
describe('useGroupSource.refreshRules — reloading the rules alone', () => {
  /** Open `groupA`, analyze its members, and settle both loads. */
  async function openAndAnalyze() {
    api.getGroupRulesForGroup.mockResolvedValue([ruleA]);
    api.getAllGroupMembers.mockResolvedValue([makeMember(0), makeMember(1)]);

    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupA);
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
    await act(async () => {
      result.current.analyzeMembers();
    });
    await waitFor(() => expect(result.current.memberStatus).toBe('done'));
    return result;
  }

  it('picks up a newly created rule while leaving the member analysis intact', async () => {
    const result = await openAndAnalyze();

    // What the paid-for walk produced, before the refresh touches anything.
    const breakdownBefore = result.current.breakdown;
    const indexBefore = result.current.memberSourceIndex;
    expect(breakdownBefore?.total).toBe(2);
    expect(indexBefore).not.toBeNull();
    const memberWalks = api.getAllGroupMembers.mock.calls.length;

    // The write dropped the org-wide snapshot, so this read sees the new rule.
    api.getGroupRulesForGroup.mockResolvedValue([ruleA, ruleB]);
    await act(async () => {
      result.current.refreshRules();
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));

    expect(result.current.feedingRules).toEqual([ruleA, ruleB]);
    // The reason this is not `open()`: the analysis survives.
    expect(result.current.breakdown).toEqual(breakdownBefore);
    expect(result.current.memberSourceIndex).toEqual(indexBefore);
    expect(result.current.memberStatus).toBe('done');
    expect(api.getAllGroupMembers).toHaveBeenCalledTimes(memberWalks);
  });

  it('holds a populated list on screen instead of flashing a spinner', async () => {
    const result = await openAndAnalyze();
    expect(result.current.feedingRules).toEqual([ruleA]);

    // `GroupRulesSection` renders its spinner instead of the list, so a
    // `loading` status over a populated pane blanks every row.
    let release: (rules: FormattedRule[]) => void = () => {};
    api.getGroupRulesForGroup.mockReturnValue(
      new Promise<FormattedRule[]>((resolve) => {
        release = resolve;
      }),
    );

    await act(async () => {
      result.current.refreshRules();
    });

    // In flight: the old list is still standing, still marked done.
    expect(result.current.rulesStatus).toBe('done');
    expect(result.current.feedingRules).toEqual([ruleA]);

    await act(async () => {
      release([ruleA, ruleB]);
    });
    await waitFor(() => expect(result.current.feedingRules).toEqual([ruleA, ruleB]));
  });

  it('does show the spinner when the empty state is what gets replaced', async () => {
    // Over an empty pane, holding the empty message through the reload would
    // read as "the rule did not land", so `loading` is the honest status.
    api.getGroupRulesForGroup.mockResolvedValue([]);
    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupA);
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
    expect(result.current.feedingRules).toEqual([]);

    let release: (rules: FormattedRule[]) => void = () => {};
    api.getGroupRulesForGroup.mockReturnValue(
      new Promise<FormattedRule[]>((resolve) => {
        release = resolve;
      }),
    );

    await act(async () => {
      result.current.refreshRules();
    });
    expect(result.current.rulesStatus).toBe('loading');

    await act(async () => {
      release([ruleA]);
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
  });

  it('does nothing when no group is open', async () => {
    const { result } = renderHook(() => useGroupSource());

    await act(async () => {
      result.current.refreshRules();
    });

    expect(api.getGroupRulesForGroup).not.toHaveBeenCalled();
    expect(result.current.rulesStatus).toBe('idle');
  });

  it('drops a refresh that lands after the insight was closed', async () => {
    const result = await openAndAnalyze();

    const late = deferred<FormattedRule[]>();
    api.getGroupRulesForGroup.mockReturnValue(late.promise);
    await act(async () => {
      result.current.refreshRules();
    });
    await act(async () => {
      result.current.close();
    });

    await act(async () => {
      late.resolve([ruleA, ruleB]);
      await late.promise;
    });

    expect(result.current.feedingRules).toEqual([]);
    expect(result.current.rulesStatus).toBe('idle');
  });

  it('surfaces a refresh failure without discarding the analysis on screen', async () => {
    const result = await openAndAnalyze();
    const breakdownBefore = result.current.breakdown;

    api.getGroupRulesForGroup.mockRejectedValue(new OktaRequestError(503, 'Okta said no'));
    await act(async () => {
      result.current.refreshRules();
    });

    await waitFor(() => expect(result.current.rulesStatus).toBe('error'));
    expect(result.current.rulesFailure).toEqual({ code: 'server', status: 503 });
    expect(result.current.breakdown).toEqual(breakdownBefore);
    expect(result.current.memberStatus).toBe('done');
  });

  it('falls back to a generic message when the rejection is not an Error', async () => {
    const result = await openAndAnalyze();

    api.getGroupRulesForGroup.mockRejectedValue('not-an-error');
    await act(async () => {
      result.current.refreshRules();
    });

    await waitFor(() => expect(result.current.rulesStatus).toBe('error'));
    expect(result.current.rulesFailure).toEqual({ code: 'unreported' });
  });

  it('swallows a refresh failure that lands after close', async () => {
    const result = await openAndAnalyze();

    const late = deferred<FormattedRule[]>();
    api.getGroupRulesForGroup.mockReturnValue(late.promise);
    await act(async () => {
      result.current.refreshRules();
    });
    await act(async () => {
      result.current.close();
    });

    await act(async () => {
      late.reject(new OktaRequestError(503, 'Okta said no'));
      await late.promise.catch(() => {});
    });

    expect(result.current.rulesFailure).toBeNull();
    expect(result.current.rulesStatus).toBe('idle');
  });
});

/**
 * The member walk streams into the roster page by page, but the classification —
 * every whole-group answer — waits for the complete set.
 */
describe('useGroupSource.analyzeMembers — streamed pages', () => {
  type OnPage = (soFar: OktaUser[]) => void;

  beforeEach(() => {
    resetEntityCache();
  });

  /** A member walk whose pages and completion the test body drives. */
  function streamingWalk() {
    const rest = deferred<OktaUser[]>();
    let onPage: OnPage | undefined;
    api.getAllGroupMembers.mockImplementation(
      (_groupId: string, options: { onPage?: OnPage } = {}) => {
        onPage = options.onPage;
        return rest.promise;
      },
    );
    return { rest, publish: (soFar: OktaUser[]) => onPage?.(soFar) };
  }

  /** Open `groupB`, start the analysis, and return the hook. */
  async function analyzeGroupB() {
    api.getGroupRulesForGroup.mockResolvedValue([ruleB]);
    const { result } = renderHook(() => useGroupSource(1));
    await act(async () => {
      result.current.open(groupB);
    });
    await waitFor(() => expect(result.current.rulesStatus).toBe('done'));
    await act(async () => {
      result.current.analyzeMembers();
    });
    return result;
  }

  it('surfaces the first page while the walk runs, and classifies only the complete set', async () => {
    const walk = streamingWalk();
    const result = await analyzeGroupB();

    const firstPage = [makeMember(0), makeMember(1)];
    await act(async () => {
      walk.publish(firstPage);
    });

    expect(result.current.provisionalRoster).toEqual({ kind: 'streaming', members: firstPage });
    expect(result.current.memberStatus).toBe('loading');
    expect(result.current.breakdown).toBeNull();
    expect(result.current.memberSourceIndex).toBeNull();
    expect(summarizeMemberSources).not.toHaveBeenCalled();

    const all = [...firstPage, makeMember(2)];
    await act(async () => {
      walk.rest.resolve(all);
      await walk.rest.promise;
    });

    await waitFor(() => expect(result.current.memberStatus).toBe('done'));
    expect(summarizeMemberSources).toHaveBeenCalledTimes(1);
    expect(vi.mocked(summarizeMemberSources).mock.calls[0][1]).toEqual(all);
    expect(result.current.breakdown).not.toBeNull();
    expect(result.current.provisionalRoster).toBeNull();
  });

  it('clears the streamed pages when the walk fails', async () => {
    const walk = streamingWalk();
    const result = await analyzeGroupB();
    await act(async () => {
      walk.publish([makeMember(0)]);
    });
    expect(result.current.provisionalRoster?.members).toHaveLength(1);

    await act(async () => {
      walk.rest.reject(new PaginatedFetchError('Member walk failed', 429));
      await walk.rest.promise.catch(() => {});
    });

    await waitFor(() => expect(result.current.memberStatus).toBe('error'));
    expect(result.current.provisionalRoster).toBeNull();
  });

  /*
    Stale-while-revalidate for the on-screen roster: a revisit past the TTL
    paints what it has at once, refreshes it with one walk, and classifies only
    the fresh set.
  */
  const membersKey = cacheKeys.groupMembers(groupB.id);
  /** Seed the cache with a complete roster that is already past its TTL. */
  const seedStale = (members: OktaUser[]) => setEntry(membersKey, members, { ttl: -1 });

  it('paints a stale roster on revisit, refreshes it with one walk, and classifies only the fresh set', async () => {
    const stale = [makeMember(0), makeMember(1)];
    seedStale(stale);
    const walk = streamingWalk();
    const result = await analyzeGroupB();

    // Before the refresh resolves: the stale roster is on screen, labelled stale,
    // and nothing has been classified from it.
    expect(result.current.provisionalRoster).toMatchObject({ kind: 'stale', members: stale });
    expect(result.current.memberStatus).toBe('loading');
    expect(result.current.breakdown).toBeNull();
    expect(summarizeMemberSources).not.toHaveBeenCalled();

    // The refresh's own pages never shrink the stale roster to a prefix.
    await act(async () => {
      walk.publish([makeMember(7)]);
    });
    expect(result.current.provisionalRoster).toMatchObject({ kind: 'stale', members: stale });

    const fresh = [makeMember(0), makeMember(7)];
    await act(async () => {
      walk.rest.resolve(fresh);
      await walk.rest.promise;
    });

    await waitFor(() => expect(result.current.memberStatus).toBe('done'));
    expect(api.getAllGroupMembers).toHaveBeenCalledTimes(1);
    expect(summarizeMemberSources).toHaveBeenCalledTimes(1);
    expect(vi.mocked(summarizeMemberSources).mock.calls[0][1]).toEqual(fresh);
    expect(result.current.provisionalRoster).toBeNull();
    expect(peekEntry(membersKey)).toMatchObject({ data: fresh, isFresh: true });
  });

  it('never paints a pre-write roster over a membership write made mid-refresh', async () => {
    seedStale([makeMember(0), makeMember(1)]);
    const walk = streamingWalk();
    const result = await analyzeGroupB();

    // A membership write lands while the refresh walk is in flight: it
    // invalidates the key and writes the post-write roster.
    const afterWrite = [makeMember(0), makeMember(9)];
    await act(async () => {
      invalidate(membersKey);
      setEntry(membersKey, afterWrite);
    });

    // The walk that started before the write now finishes with the old roster.
    await act(async () => {
      walk.rest.resolve([makeMember(0), makeMember(1)]);
      await walk.rest.promise;
    });

    await waitFor(() => expect(result.current.memberStatus).toBe('done'));
    expect(peekEntry(membersKey)?.data).toEqual(afterWrite);
    expect(summarizeMemberSources).toHaveBeenCalledTimes(1);
    expect(vi.mocked(summarizeMemberSources).mock.calls[0][1]).toEqual(afterWrite);
  });
});
