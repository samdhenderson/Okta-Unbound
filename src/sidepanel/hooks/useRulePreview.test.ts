/**
 * Tests for the rule builder's preview hook, mocked at the `useOktaApi` facade
 * with a URL-routed fake transport and the real `runOperation` shape.
 *
 * The claims pinned here: the preview never runs on its own and never reads
 * while the tab is hidden; a result belongs to the text that produced it; every
 * candidate is decided by the evaluator, so a search row the condition does not
 * match is not counted; an id-based membership clause is decided from the
 * walked rosters; a partial walk — a failed page or a row that did not validate
 * — states no population count; a failure is a code; and the logs carry no
 * condition text, search expression, or user.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeCore, sequentialRunOperation } from '@/test/factories/coreApi';
import { resetEntityCache } from '@/sidepanel/cache/entityCache';
import type { CoreApi } from '@/sidepanel/hooks/useOktaApi/core';
import type { OktaUserProfileSchema } from '@/shared/schemas/okta';
import type { FormattedRule } from '@/shared/types';
import { RULE_CONDITION_FACTS, type RuleConditionFacts } from '@/shared/rules/ruleConditionFacts';

const { logCalls, facade } = vi.hoisted(() => ({
  logCalls: [] as unknown[][],
  facade: { current: null as unknown },
}));

vi.mock('../../shared/utils/logger', () => ({
  createLogger: () => {
    const record =
      (level: string) =>
      (...args: unknown[]) =>
        logCalls.push([level, ...args]);
    return {
      debug: record('debug'),
      info: record('info'),
      warn: record('warn'),
      error: record('error'),
    };
  },
}));

vi.mock('./useOktaApi', () => ({ useOktaApi: () => facade.current }));

import { useRulePreview, type UseRulePreviewOptions } from './useRulePreview';
import { MAX_GROUPS_PER_NAME_SEARCH } from '../../shared/rules/builder/preview/previewInputs';
import { costSentence } from '../selection/verbs/costSentence';
import { outcomeFromPreview } from '../components/rules/builder/preview/previewOutcome';

const SCHEMA: OktaUserProfileSchema = {
  definitions: { custom: { properties: { department: { title: 'Department', type: 'string' } } } },
};

const RULE_ID = '0prFAKE0000000000001';
const OTHER_RULE_ID = '0prFAKE0000000000002';
const TARGET = '00gFAKE0000000000001';
const REF = '00gFAKE0000000000002';

const user = (n: number, department: string, status = 'ACTIVE') => ({
  id: `00uFAKE00000000000${String(n).padStart(2, '0')}`,
  status,
  profile: {
    firstName: 'User',
    lastName: String(n),
    login: `user${n}@example.com`,
    email: `user${n}@example.com`,
    department,
  },
});
const uid = (n: number) => user(n, '').id;

/** A roster row, credited by Okta's embed to the given rules. */
const member = (n: number, department: string, ruleIds: string[]) => ({
  ...user(n, department),
  _embedded: { 'group-rules': ruleIds.map((id) => ({ id, name: `Rule ${id.slice(-1)}` })) },
});

const rawRule = (id: string, expression: string) => ({
  id,
  name: `Rule ${id.slice(-1)}`,
  status: 'ACTIVE',
  type: 'group_rule',
  conditions: { expression: { type: 'urn:okta:expression:1.0', value: expression } },
  actions: { assignUserToGroups: { groupIds: [TARGET] } },
});

const RULE: FormattedRule = {
  id: RULE_ID,
  name: 'Rule 1',
  status: 'ACTIVE',
  condition: 'department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: [TARGET],
  userAttributes: ['department'],
  excludedUserIds: [],
  created: '2026-01-01T00:00:00.000Z',
  lastUpdated: '2026-01-01T00:00:00.000Z',
};

const SOURCE = 'user.department == "Engineering"';

/** Facts as if both preview gates had been verified against a test org. */
const VERIFIED: RuleConditionFacts = {
  ...RULE_CONDITION_FACTS,
  defaultStatusScope: {
    ...RULE_CONDITION_FACTS.defaultStatusScope,
    state: { status: 'verified', value: ['ACTIVE'], verifiedOn: '2026-10-01' },
  },
  conditionEditRemovesNonMatching: {
    ...RULE_CONDITION_FACTS.conditionEditRemovesNonMatching,
    state: { status: 'verified', value: 'removed-on-reactivate', verifiedOn: '2026-10-01' },
  },
};

/** As if a live org had confirmed a name search returns every group type. */
const NAMES_VERIFIED: RuleConditionFacts = {
  ...RULE_CONDITION_FACTS,
  groupSearchCoversEveryType: {
    ...RULE_CONDITION_FACTS.groupSearchCoversEveryType,
    state: { status: 'verified', value: true, verifiedOn: '2026-10-05' },
  },
};

type Pages = Array<unknown[] | 'fail'>;
interface Org {
  search?: Pages;
  rosters?: Record<string, Pages>;
  /** Group search pages, keyed by the decoded `search=` expression. */
  groupSearches?: Record<string, Pages>;
  rules?: unknown[];
  schema?: OktaUserProfileSchema | null;
}

const ok = (data: unknown, headers: Record<string, string> = {}) => ({
  success: true,
  data,
  headers,
});
const FAILED = { success: false, error: 'boom', status: 500 };

/** Serve a paged list: page n carries a next link while page n+1 exists. */
function paged(pages: Pages, url: string, base: string) {
  const match = /[?&]page=(\d+)/.exec(url);
  const page = match ? Number(match[1]) : 0;
  const rows = pages[page];
  if (rows === undefined || rows === 'fail') return FAILED;
  const headers: Record<string, string> =
    page + 1 < pages.length
      ? { link: `<https://example.okta.com${base}?limit=200&page=${page + 1}>; rel="next"` }
      : {};
  return ok(rows, headers);
}

const DEFAULT_ORG: Required<Omit<Org, 'schema' | 'groupSearches'>> = {
  search: [[user(1, 'Engineering'), user(2, 'Engineering'), user(3, 'Sales')]],
  rosters: {
    [TARGET]: [
      [
        member(1, 'Engineering', [RULE_ID]),
        member(8, 'Sales', [RULE_ID]),
        member(9, 'Ops', [RULE_ID]),
        member(7, 'Ops', []),
      ],
    ],
    [REF]: [[member(1, 'Engineering', []), member(4, 'Sales', [])]],
  },
  rules: [rawRule(OTHER_RULE_ID, 'user.department == "Sales"')],
};

function install(org: Org = {}, runOperation: unknown = sequentialRunOperation()) {
  const search = org.search ?? DEFAULT_ORG.search;
  const rosters = { ...DEFAULT_ORG.rosters, ...org.rosters };
  const requested: string[] = [];
  const makeApiRequest = vi.fn(async (url: string) => {
    requested.push(url);
    if (url.startsWith('/api/v1/users?')) return paged(search, url, '/api/v1/users');
    if (url.startsWith('/api/v1/groups/rules')) return ok(org.rules ?? DEFAULT_ORG.rules);
    if (url.startsWith('/api/v1/groups?search=')) {
      const search = new URL(`https://x${url}`).searchParams.get('search') ?? '';
      return paged(org.groupSearches?.[search] ?? [[]], url, '/api/v1/groups');
    }
    const roster = /^\/api\/v1\/groups\/([^/]+)\/users/.exec(url);
    if (roster) {
      const id = decodeURIComponent(roster[1]);
      return paged(rosters[id] ?? [[]], url, `/api/v1/groups/${id}/users`);
    }
    throw new Error(`unexpected ${url}`);
  });
  const core = makeFakeCore({
    makeApiRequest: makeApiRequest as unknown as CoreApi['makeApiRequest'],
    runOperation,
  });
  const getUserProfileSchema = vi.fn(async () => (org.schema === undefined ? SCHEMA : org.schema));
  facade.current = {
    makeApiRequest: core.makeApiRequest,
    runOperation: core.runOperation,
    getUserProfileSchema,
  };
  return { makeApiRequest, getUserProfileSchema, requested };
}

const BASE: UseRulePreviewOptions = {
  source: SOURCE,
  rule: RULE,
  isActive: true,
  targetTabId: 1,
  oktaOrigin: null,
};

function render(options: Partial<UseRulePreviewOptions> = {}) {
  return renderHook((props: UseRulePreviewOptions) => useRulePreview(props), {
    initialProps: { ...BASE, ...options },
  });
}

type Hook = ReturnType<typeof render>;

async function armed(hook: Hook) {
  await waitFor(() => expect(hook.result.current.state.status).toBe('armed'));
}

async function runToDone(hook: Hook) {
  await armed(hook);
  act(() => hook.result.current.run());
  await waitFor(() => expect(hook.result.current.state.status).toBe('done'));
  const { state } = hook.result.current;
  if (state.status !== 'done') throw new Error('not done');
  return state.result;
}

beforeEach(() => {
  resetEntityCache();
  logCalls.length = 0;
});

describe('useRulePreview', () => {
  it('arms with a quote naming every walk, and reads nothing until run', async () => {
    const { requested } = install();
    const hook = render();
    await armed(hook);
    expect(hook.result.current.quote).toEqual({
      requests: 0,
      walks: [
        { kind: 'user-search', count: 1 },
        { kind: 'membership', count: 1 },
        { kind: 'group-rule', count: 1 },
      ],
      writes: 0,
    });
    // Only the schema's request has been made — through the facade, not a walk.
    expect(requested).toEqual([]);
  });

  it('counts matches whose type is not the org default once the default type is passed, and withholds when it is not (I-058)', async () => {
    const typed = (n: number, department: string, typeId: string) => ({
      ...user(n, department),
      type: { id: typeId },
    });
    install({
      search: [
        [
          typed(1, 'Engineering', 'otyFAKEDEFAULT'),
          typed(2, 'Engineering', 'otyFAKECUSTOM'),
          typed(3, 'Sales', 'otyFAKECUSTOM'),
        ],
      ],
    });
    const result = await runToDone(
      render({ facts: VERIFIED, defaultUserTypeId: 'otyFAKEDEFAULT' }),
    );
    // User 3 does not match, so only user 2 is a matching custom-type user.
    expect(result.stepDown.customType).toEqual({ state: 'known', n: 1 });

    install();
    const withheld = await runToDone(
      render({ facts: VERIFIED, defaultUserTypeId: 'otyFAKEDEFAULT' }),
    );
    // These rows carry no type: withheld, not zero.
    expect(withheld.stepDown.customType).toEqual({
      state: 'withheld',
      reason: 'member-user-type-not-read',
    });
  });

  it('runs: the search is encoded once and carries every status, rows decided by the evaluator', async () => {
    const { requested } = install();
    const hook = render({ facts: VERIFIED });
    const result = await runToDone(hook);

    const searchUrl = requested.find((url) => url.startsWith('/api/v1/users?search='));
    // One decode recovers the expression: it was encoded exactly once.
    const search = new URL(`https://x${searchUrl}`).searchParams.get('search') ?? '';
    expect(search).toContain('profile.department eq "Engineering"');
    expect(search).toContain('status eq "DEPROVISIONED"');
    expect(requested).toContain(`/api/v1/groups/${TARGET}/users?limit=200&expand=group-rules`);

    expect(result.source).toBe('search');
    expect(result.complete).toBe(true);
    expect(result.stepDown.checked).toBe(3);
    // User 3 came back from the search but the condition does not match them.
    expect(result.stepDown.matches).toEqual({ state: 'known', n: 2 });
    expect(result.stepDown.wouldBe).toEqual({
      state: 'known',
      n: 2,
      userIds: [uid(1), uid(2)],
    });
    // Okta's default user type is not read: the info row is withheld, not guessed.
    expect(result.stepDown.customType).toEqual({
      state: 'withheld',
      reason: 'default-user-type-not-read',
    });

    const [target] = result.targets;
    expect(target.groupId).toBe(TARGET);
    expect(target.gainLose.gain).toEqual({ state: 'known', userIds: [uid(2)] });
    // User 8 is held by the other active rule; user 7 is a direct add; user 9 leaves.
    expect(target.gainLose.lose).toEqual({
      state: 'predicted',
      leaving: [uid(9)],
      undetermined: [],
    });
    expect(result.changed.total).toEqual({ state: 'known', n: 2 });
    expect(result.changed.sample).toEqual([
      { userId: uid(2), groupId: TARGET, change: 'join' },
      { userId: uid(9), groupId: TARGET, change: 'leave' },
    ]);
    expect(result.sampleUsers.get(uid(9))?.id).toBe(uid(9));
  });

  it('withholds what the pending facts gate, under the repo’s real facts', async () => {
    install();
    const result = await runToDone(render());
    expect(result.stepDown.matches).toEqual({ state: 'known', n: 2 });
    expect(result.stepDown.wouldBe).toEqual({
      state: 'withheld',
      reason: 'status-scope-unverified',
    });
    expect(result.changed.total).toEqual({ state: 'withheld', reason: 'status-scope-unverified' });
  });

  it('drops the result when the text changes, and does not bring it back on revert', async () => {
    install();
    const hook = render({ facts: VERIFIED });
    await runToDone(hook);

    hook.rerender({ ...BASE, facts: VERIFIED, source: 'user.department == "Sales"' });
    expect(hook.result.current.state.status).toBe('armed');

    hook.rerender({ ...BASE, facts: VERIFIED });
    expect(hook.result.current.state.status).toBe('armed');
  });

  it('drops the result when the org changes, and does not bring it back on switching back', async () => {
    install();
    const first: UseRulePreviewOptions = {
      ...BASE,
      facts: VERIFIED,
      oktaOrigin: 'https://first.example.com',
    };
    const hook = render(first);
    await runToDone(hook);

    // Same text, same targets, another org: the first org's users are not shown.
    hook.rerender({ ...first, oktaOrigin: 'https://second.example.com' });
    expect(hook.result.current.state.status).not.toBe('done');

    hook.rerender(first);
    expect(hook.result.current.state.status).not.toBe('done');
  });

  it('never fetches while the tab is hidden, even when run is pressed', async () => {
    const { makeApiRequest, getUserProfileSchema } = install();
    const hook = render({ isActive: false });
    act(() => hook.result.current.run());
    await act(async () => {});
    expect(getUserProfileSchema).not.toHaveBeenCalled();
    expect(makeApiRequest).not.toHaveBeenCalled();
    expect(hook.result.current.state.status).toBe('idle');
  });

  it('withholds with no Okta tab connected', () => {
    const { getUserProfileSchema } = install();
    const hook = render({ targetTabId: null });
    expect(hook.result.current.state).toEqual({ status: 'withheld', reason: 'not-connected' });
    expect(getUserProfileSchema).not.toHaveBeenCalled();
  });

  it('offers the scan path when no search or roster bounds the condition', async () => {
    install();
    const hook = render({ source: 'user.department != "Engineering"' });
    await waitFor(() =>
      expect(hook.result.current.state).toEqual({
        status: 'needs-scan',
        reason: 'negation',
        canScan: true,
      }),
    );
    expect(hook.result.current.quote).toBeNull();
  });

  it('reads the referenced rosters as candidates and decides membership from them', async () => {
    install();
    const hook = render({
      source: `isMemberOfGroup("${REF}") && user.department == "Engineering"`,
    });
    await armed(hook);
    // The referenced roster and the target roster: two membership walks, no search.
    expect(hook.result.current.quote?.walks).toEqual([
      { kind: 'membership', count: 2 },
      { kind: 'group-rule', count: 1 },
    ]);
    const result = await runToDone(hook);
    expect(result.source).toBe('rosters');
    expect(result.stepDown.checked).toBe(2);
    // User 1 is in the group and in Engineering; user 4 is in the group but in Sales.
    expect(result.stepDown.matches).toEqual({ state: 'known', n: 1 });
    expect(result.stepDown.unevaluable).toEqual({ state: 'known', n: 0, reasons: [] });
  });

  it('unions a search with a roster for an OR of the two, each user decided once', async () => {
    const { requested } = install();
    const hook = render({
      source: `isMemberOfGroup("${REF}") || user.department == "Engineering"`,
    });
    await armed(hook);
    expect(hook.result.current.quote?.walks).toEqual([
      { kind: 'user-search', count: 1 },
      { kind: 'membership', count: 2 },
      { kind: 'group-rule', count: 1 },
    ]);
    const result = await runToDone(hook);
    expect(result.source).toBe('union');
    expect(result.complete).toBe(true);
    // Search: users 1, 2, 3. Roster: users 1 and 4. User 1 is counted once.
    expect(result.stepDown.checked).toBe(4);
    expect(result.candidates.map((u) => u.id).sort()).toEqual(
      [uid(1), uid(2), uid(3), uid(4)].sort(),
    );
    // 1 and 2 are in Engineering; 4 is in the group; 3 is neither.
    expect(result.stepDown.matches).toEqual({ state: 'known', n: 3 });
    expect(result.stepDown.unevaluable).toEqual({ state: 'known', n: 0, reasons: [] });
    expect(requested.filter((url) => url.startsWith(`/api/v1/groups/${REF}/users`))).toHaveLength(
      1,
    );
  });

  it('keeps the smallest roster when two group clauses are ANDed', async () => {
    install();
    const result = await runToDone(
      render({ source: `isMemberOfGroup("${TARGET}") && isMemberOfGroup("${REF}")` }),
    );
    expect(result.source).toBe('rosters');
    // TARGET holds four members, REF two: REF's members are the candidates.
    expect(result.stepDown.checked).toBe(2);
    expect(result.stepDown.matches).toEqual({ state: 'known', n: 1 });
  });

  it('resolves a group name through a group search, reads those rosters as candidates, and decides exactly', async () => {
    const OTHER = '00gFAKE0000000000003';
    const NAME_SEARCH = 'profile.name eq "Fake Ref"';
    const { requested } = install({
      // A case-folding group search would also return "fake ref": a superset.
      groupSearches: {
        [NAME_SEARCH]: [
          [
            { id: REF, profile: { name: 'Fake Ref' } },
            { id: OTHER, profile: { name: 'fake ref' } },
          ],
        ],
      },
      rosters: { [OTHER]: [[member(5, 'Engineering', [])]] },
    });
    const hook = render({
      source: 'isMemberOfGroupName("Fake Ref") && user.department == "Engineering"',
      facts: NAMES_VERIFIED,
    });
    await armed(hook);
    expect(hook.result.current.quote?.walks).toEqual([
      { kind: 'membership', count: 1 },
      { kind: 'group-rule', count: 1 },
      { kind: 'group-name-search', count: 1, upTo: MAX_GROUPS_PER_NAME_SEARCH },
    ]);
    const result = await runToDone(hook);
    expect(result.source).toBe('rosters');
    expect(result.complete).toBe(true);
    // No user search: the rosters' rows are the candidates.
    expect(requested.some((url) => url.startsWith('/api/v1/users'))).toBe(false);
    expect(result.stepDown.checked).toBe(3);
    // User 1 is in "Fake Ref" and Engineering. User 5 is in Engineering but only
    // in "fake ref", which the case-sensitive name does not match.
    expect(result.stepDown.matches).toEqual({ state: 'known', n: 1 });
    expect(result.stepDown.unevaluable).toEqual({ state: 'known', n: 0, reasons: [] });
  });

  it('offers only the scan for a group name while the group-search scope is unverified', async () => {
    const { requested } = install();
    const hook = render({ source: 'isMemberOfGroupName("Fake Ref")' });
    await waitFor(() =>
      expect(hook.result.current.state).toEqual({
        status: 'needs-scan',
        reason: 'group-search-scope-unverified',
        canScan: true,
      }),
    );
    expect(requested).toEqual([]);
  });

  it('states no population count when a group search does not finish', async () => {
    const NAME_SEARCH = 'profile.name sw "Fake"';
    install({
      groupSearches: { [NAME_SEARCH]: [[{ id: REF, profile: { name: 'Fake Ref' } }], 'fail'] },
    });
    const result = await runToDone(
      render({ source: 'isMemberOfGroupNameStartsWith("Fake")', facts: NAMES_VERIFIED }),
    );
    // A half-read search names some groups, not all: none of it is used.
    expect(result.complete).toBe(false);
    expect(result.stepDown.checked).toBe(0);
    expect(result.stepDown.matches).toEqual({ state: 'withheld', reason: 'population-incomplete' });
    expect(result.changed.total).toMatchObject({ state: 'withheld' });
  });

  it('builds a group context from a referenced roster for a negated membership clause', async () => {
    install();
    const hook = render({
      source: `user.department == "Engineering" && !isMemberOfGroup("${REF}")`,
    });
    const result = await runToDone(hook);
    expect(result.source).toBe('search');
    // Users 1 and 2 are in Engineering; user 1 is in the referenced group.
    expect(result.stepDown.matches).toEqual({ state: 'known', n: 1 });
    expect(result.stepDown.unevaluable).toEqual({ state: 'known', n: 0, reasons: [] });
  });

  it('leaves membership unevaluable when a referenced roster did not arrive whole', async () => {
    install({ rosters: { [REF]: [[member(1, 'Engineering', [])], 'fail'] } });
    const hook = render({
      source: `user.department == "Engineering" && !isMemberOfGroup("${REF}")`,
    });
    const result = await runToDone(hook);
    // Without a whole roster there is no context, so every candidate is undecided.
    expect(result.stepDown.unevaluable).toEqual({
      state: 'known',
      n: 3,
      reasons: [{ reason: 'group-membership-fn', n: 3 }],
    });
    expect(result.stepDown.wouldBe).toMatchObject({ state: 'withheld' });
  });

  it('states no population count when a search page fails', async () => {
    install({ search: [[user(1, 'Engineering')], 'fail'] });
    const hook = render({ facts: VERIFIED });
    const result = await runToDone(hook);
    expect(result.complete).toBe(false);
    expect(result.stepDown.checked).toBe(1);
    expect(result.stepDown.matches).toEqual({ state: 'withheld', reason: 'population-incomplete' });
    expect(result.targets[0].gainLose.gain).toEqual({
      state: 'withheld',
      reason: 'population-incomplete',
    });
    expect(result.changed.total).toMatchObject({ state: 'withheld' });
  });

  it('treats a search row that fails validation as a hole in the walk', async () => {
    const noStatus = { ...user(2, 'Engineering'), status: undefined };
    install({ search: [[user(1, 'Engineering'), noStatus]] });
    const hook = render({ facts: VERIFIED });
    const result = await runToDone(hook);
    expect(result.complete).toBe(false);
    expect(result.stepDown.checked).toBe(1);
    expect(result.stepDown.matches).toEqual({ state: 'withheld', reason: 'population-incomplete' });
  });

  it('fails with a code when the run throws', async () => {
    install(
      {},
      vi.fn(async () => {
        throw new Error('scheduler down');
      }),
    );
    const hook = render();
    await armed(hook);
    act(() => hook.result.current.run());
    await waitFor(() =>
      expect(hook.result.current.state).toEqual({ status: 'failed', reason: 'preview-failed' }),
    );
  });

  it('fails with a code when the profile schema cannot be read, and run retries it', async () => {
    const { getUserProfileSchema } = install({ schema: null });
    const hook = render();
    await waitFor(() =>
      expect(hook.result.current.state).toEqual({ status: 'failed', reason: 'schema-unavailable' }),
    );
    getUserProfileSchema.mockResolvedValue(SCHEMA);
    act(() => hook.result.current.run());
    await armed(hook);
    expect(getUserProfileSchema).toHaveBeenCalledTimes(2);
  });

  it('cancel stops a running preview and returns to armed', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sequential = sequentialRunOperation();
    install(
      {},
      vi.fn(async (...args: Parameters<typeof sequential>) => {
        await gate;
        return sequential(...args);
      }),
    );
    const hook = render();
    await armed(hook);
    act(() => hook.result.current.run());
    expect(hook.result.current.state.status).toBe('running');
    act(() => hook.result.current.cancel());
    expect(hook.result.current.state.status).toBe('armed');
    await act(async () => release());
    expect(hook.result.current.state.status).toBe('armed');
  });

  /** A runOperation held until released, so a test can act while a run is in flight. */
  function heldRunOperation() {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sequential = sequentialRunOperation();
    const runOperation = vi.fn(async (...args: Parameters<typeof sequential>) => {
      await gate;
      return sequential(...args);
    });
    return { runOperation, release: () => release() };
  }

  it('stops a running preview at its next page when the tab is hidden, and re-arms', async () => {
    const held = heldRunOperation();
    const { makeApiRequest } = install({}, held.runOperation);
    const hook = render();
    await armed(hook);
    act(() => hook.result.current.run());
    expect(hook.result.current.state.status).toBe('running');

    hook.rerender({ ...BASE, isActive: false });
    await act(async () => held.release());
    // Every walk polls the stop before its first page: nothing was fetched.
    expect(makeApiRequest).not.toHaveBeenCalled();

    hook.rerender({ ...BASE, isActive: true });
    expect(hook.result.current.state.status).toBe('armed');
  });

  it('stops a running preview at its next page when the hook unmounts', async () => {
    const held = heldRunOperation();
    const { makeApiRequest } = install({}, held.runOperation);
    const hook = render();
    await armed(hook);
    act(() => hook.result.current.run());
    hook.unmount();
    await act(async () => held.release());
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it('quotes the group-name walk with its cap', async () => {
    install();
    const hook = render({ source: 'isMemberOfGroupName("Fake Ref")', facts: NAMES_VERIFIED });
    await armed(hook);
    const quote = hook.result.current.quote;
    expect(quote?.walks?.at(-1)).toEqual({
      kind: 'group-name-search',
      count: 1,
      upTo: MAX_GROUPS_PER_NAME_SEARCH,
    });
    expect(costSentence(quote ?? { requests: 0, writes: 0 })).toBe(
      `Takes 1 membership walk, 1 group-rule walk and 1 group-name search walk, then one membership walk for each group it finds, up to ${MAX_GROUPS_PER_NAME_SEARCH}.`,
    );
  });

  it('withholds the counts and names the cap when a group name matches too many groups', async () => {
    const NAME_SEARCH = 'profile.name sw "Fake"';
    const many = Array.from({ length: MAX_GROUPS_PER_NAME_SEARCH + 1 }, (_, i) => ({
      id: `00gFAKE${String(i + 100).padStart(13, '0')}`,
      profile: { name: `Fake ${i}` },
    }));
    const { requested } = install({ groupSearches: { [NAME_SEARCH]: [many] } });
    const result = await runToDone(
      render({ source: 'isMemberOfGroupNameStartsWith("Fake")', facts: NAMES_VERIFIED }),
    );
    expect(result.groupNamesOverCap).toBe(true);
    expect(result.complete).toBe(false);
    expect(result.stepDown.checked).toBe(0);
    // Only the target's roster was walked: none of the matched groups'.
    expect(requested.filter((url) => /\/api\/v1\/groups\/[^/?]+\/users/.test(url))).toEqual([
      `/api/v1/groups/${TARGET}/users?limit=200&expand=group-rules`,
    ]);
    const outcome = outcomeFromPreview(result);
    expect(outcome.stepDown.matches).toEqual({ state: 'withheld', reason: 'group-names-over-cap' });
  });

  it('logs counts and codes only — never the condition, the search, or a user', async () => {
    install({ search: [[user(1, 'Engineering')], 'fail'] });
    await runToDone(render());
    expect(logCalls.length).toBeGreaterThan(0);
    const logged = JSON.stringify(logCalls);
    for (const secret of ['Engineering', 'department', 'example.com', uid(1)]) {
      expect(logged).not.toContain(secret);
    }
  });
});
