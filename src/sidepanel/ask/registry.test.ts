/**
 * Unit tests for what each Ask verb says it will spend, and when it may run.
 *
 * The subject is ADR-0007: a quote is exact arithmetic or a named walk, never a
 * guess. A roster becomes arithmetic only when its member count is in memory;
 * a read the facts call warm costs nothing and is not quoted.
 */
import { describe, it, expect } from 'vitest';
import { ASK_VERBS, type CostFacts, type WarmRead } from './registry';
import { costSentence } from '../selection/verbs/costSentence';
import type { SlotMap } from './slots';
import { deptEng, engineering, joe, jon, salesforce } from '../../test/factories/ask';

/** Facts with nothing cached and no member counts. */
const cold: CostFacts = { isWarm: () => false, memberCount: () => null };

/** Facts with the given reads warm and the given member counts known. */
const facts = (warm: WarmRead['kind'][] = [], counts: Record<string, number> = {}): CostFacts => ({
  isWarm: (read) => warm.includes(read.kind),
  memberCount: (groupId) => counts[groupId] ?? null,
});

describe('ready', () => {
  it.each<[keyof typeof ASK_VERBS, SlotMap, boolean]>([
    ['compare', { u1: joe }, false],
    ['compare', { u1: joe, u2: jon }, true],
    ['access', { u1: joe }, false],
    ['access', { u1: joe, tgt: salesforce }, true],
    // Compare's narrowing app is not the Access target: filling one does not ready the other.
    ['access', { u1: joe, app: salesforce }, false],
    ['compose', {}, false],
    ['compose', { grp: engineering }, true],
    ['find', { pred: deptEng }, true],
    ['build', { pred: deptEng }, false],
    ['build', { pred: deptEng, grp: engineering }, true],
  ])('%s with %o is ready: %s', (verb, slots, expected) => {
    expect(ASK_VERBS[verb].ready(slots)).toBe(expected);
  });
});

describe('cost', () => {
  it('names a group-list walk and an app walk per user for Compare', () => {
    expect(ASK_VERBS.compare.cost({ u1: joe, u2: jon }, cold)).toEqual({
      requests: 0,
      walks: [
        { kind: 'user-membership', count: 2 },
        { kind: 'app-assignment', count: 2 },
      ],
      writes: 0,
    });
  });

  it('drops the reads already cached', () => {
    expect(ASK_VERBS.compare.cost({ u1: joe, u2: jon }, facts(['user-groups'])).walks).toEqual([
      { kind: 'app-assignment', count: 2 },
    ]);
  });

  it('quotes every read Access may make, including the ones only a "no" needs', () => {
    expect(ASK_VERBS.access.cost({ u1: joe, tgt: salesforce }, cold)).toEqual({
      // The user's assignment to the app, and the user record the rules assess.
      requests: 2,
      walks: [
        { kind: 'app-group-assignment', count: 1 },
        { kind: 'user-membership', count: 1 },
        { kind: 'group-rule', count: 1 },
        // The user's app list, read when the assignment and their groups disagree.
        { kind: 'app-assignment', count: 1 },
      ],
      writes: 0,
    });
  });

  it('prices a roster in exact pages when the member count is known', () => {
    // 1,284 members at 200 a page is 7 requests, not "about 7".
    expect(
      ASK_VERBS.compose.cost({ grp: engineering }, facts([], { [engineering.id]: 1284 })),
    ).toEqual({
      requests: 7,
      walks: [{ kind: 'group-rule', count: 1 }],
      writes: 0,
    });
  });

  it('prices an empty group as the one request that finds it empty', () => {
    expect(
      ASK_VERBS.compose.cost({ grp: engineering }, facts([], { [engineering.id]: 0 })).requests,
    ).toBe(1);
  });

  it('names the membership walk when the member count is not in memory', () => {
    expect(ASK_VERBS.compose.cost({ grp: engineering }, cold)).toEqual({
      requests: 0,
      walks: [
        { kind: 'membership', count: 1 },
        { kind: 'group-rule', count: 1 },
      ],
      writes: 0,
    });
  });

  it('costs nothing when the roster and rules are both cached', () => {
    const cost = ASK_VERBS.compose.cost(
      { grp: engineering },
      facts(['group-members', 'group-rules']),
    );
    expect(costSentence(cost)).toBe('Takes no requests.');
  });

  it('names a user-search walk for Find, plus the schema read when it is cold', () => {
    expect(ASK_VERBS.find.cost({ pred: deptEng }, cold)).toEqual({
      requests: 1,
      walks: [{ kind: 'user-search', count: 1 }],
      writes: 0,
    });
    expect(ASK_VERBS.find.cost({ pred: deptEng }, facts(['user-schema'])).requests).toBe(0);
  });

  it('previews Build without a write: the search, the roster and the rules', () => {
    expect(
      ASK_VERBS.build.cost(
        { pred: deptEng, grp: engineering },
        facts([], { [engineering.id]: 450 }),
      ),
    ).toEqual({
      requests: 4,
      walks: [
        { kind: 'user-search', count: 1 },
        { kind: 'group-rule', count: 1 },
      ],
      writes: 0,
    });
  });

  it('reads as a sentence the reader can agree to', () => {
    expect(costSentence(ASK_VERBS.compare.cost({ u1: joe, u2: jon }, cold))).toBe(
      'Takes 2 user group-list walks and 2 app-assignment walks.',
    );
  });
});
