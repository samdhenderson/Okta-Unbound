/**
 * Tests for the membership intents: adding a by-id membership row, and adding
 * and removing a group id, switching between `isMemberOfGroup` and
 * `isMemberOfAnyGroup`.
 */
import { describe, expect, it } from 'vitest';
import { afterIntent, refusalOf } from '../../../../test/factories/sentence';
import type { SentenceContext } from './editKit';
import { addGroupId, addMembership, removeGroupId } from './membershipIntents';

const ctx: SentenceContext = { surface: 'groupRule' };
const ID1 = '00gFAKE00000000000A1';
const ID2 = '00gFAKE00000000000A2';
const ID3 = '00gFAKE00000000000A3';

describe('addGroupId', () => {
  it('turns one id into isMemberOfAnyGroup, keeping the written id as it is', () => {
    expect(afterIntent(`isMemberOfGroup('${ID1}')`, (doc) => addGroupId(doc, ctx, [0], ID2))).toBe(
      `isMemberOfAnyGroup('${ID1}', "${ID2}")`,
    );
  });

  it('appends to isMemberOfAnyGroup, under a `!` too', () => {
    expect(
      afterIntent(`!isMemberOfAnyGroup("${ID1}", "${ID2}")`, (doc) =>
        addGroupId(doc, ctx, [0], ID3),
      ),
    ).toBe(`!isMemberOfAnyGroup("${ID1}", "${ID2}", "${ID3}")`);
  });

  it('refuses a membership by name', () => {
    expect(refusalOf('isMemberOfGroupName("Sales")', (doc) => addGroupId(doc, ctx, [0], ID1))).toBe(
      'not-by-ids',
    );
    expect(refusalOf('user.a == "x"', (doc) => addGroupId(doc, ctx, [0], ID1))).toBe(
      'not-a-membership',
    );
  });
});

describe('removeGroupId', () => {
  it('turns two ids into isMemberOfGroup, and drops one of several', () => {
    expect(
      afterIntent(`isMemberOfAnyGroup("${ID1}", '${ID2}')`, (doc) =>
        removeGroupId(doc, ctx, [0], 0),
      ),
    ).toBe(`isMemberOfGroup('${ID2}')`);
    expect(
      afterIntent(`isMemberOfAnyGroup("${ID1}", "${ID2}", "${ID3}")`, (doc) =>
        removeGroupId(doc, ctx, [0], 1),
      ),
    ).toBe(`isMemberOfAnyGroup("${ID1}", "${ID3}")`);
  });

  it('keeps the last id: deleting the row is a different intent', () => {
    expect(refusalOf(`isMemberOfGroup("${ID1}")`, (doc) => removeGroupId(doc, ctx, [0], 0))).toBe(
      'last-group-id',
    );
    expect(refusalOf(`isMemberOfGroup("${ID1}")`, (doc) => removeGroupId(doc, ctx, [0], 4))).toBe(
      'index-out-of-range',
    );
  });
});

describe('addMembership', () => {
  it('adds a membership row by one id or several, with the group’s connective', () => {
    expect(afterIntent('user.a == "x"', (doc) => addMembership(doc, ctx, [], 1, [ID1]))).toBe(
      `user.a == "x" && isMemberOfGroup("${ID1}")`,
    );
    expect(
      afterIntent('user.a == "x" || user.b == "y"', (doc) =>
        addMembership(doc, ctx, [], 0, [ID1, ID2]),
      ),
    ).toBe(`isMemberOfAnyGroup("${ID1}", "${ID2}") || user.a == "x" || user.b == "y"`);
  });

  it('refuses no ids, a missing group and a position outside it', () => {
    expect(refusalOf('user.a == "x"', (doc) => addMembership(doc, ctx, [], 0, []))).toBe(
      'no-group-ids',
    );
    expect(refusalOf('user.a == "x"', (doc) => addMembership(doc, ctx, [0], 0, [ID1]))).toBe(
      'no-such-group',
    );
    expect(refusalOf('user.a == "x"', (doc) => addMembership(doc, ctx, [], 4, [ID1]))).toBe(
      'index-out-of-range',
    );
  });
});
