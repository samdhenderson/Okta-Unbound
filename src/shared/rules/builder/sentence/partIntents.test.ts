/**
 * Tests for the sentence editor's part intents: negating a row (never writing
 * `!!`), parts of joined text, items of a list, removing a fallback, and how a
 * membership row names its groups — each carrying untouched text as written.
 */
import { describe, expect, it } from 'vitest';
import { afterIntent, refusalOf } from '../../../../test/factories/sentence';
import { createDoc } from '../document';
import type { SentenceContext } from './editKit';
import {
  addListItem,
  addPart,
  negateRow,
  removeFallback,
  removeListItem,
  removePart,
  setMembershipBy,
} from './partIntents';

const ctx: SentenceContext = { surface: 'groupRule' };
const mapping: SentenceContext = { surface: 'profileMapping' };

describe('negateRow', () => {
  it('wraps a row in a negation, and removes one', () => {
    expect(afterIntent('user.a > 3 && user.b == "x"', (d) => negateRow(d, ctx, [0]))).toBe(
      '!(user.a > 3) && user.b == "x"',
    );
    expect(afterIntent('!isMemberOfGroup("00gFAKE1")', (d) => negateRow(d, ctx, [0]))).toBe(
      'isMemberOfGroup("00gFAKE1")',
    );
  });

  it('un-negates the one row of a none group of one rather than writing a second !, its brackets kept as written', () => {
    expect(afterIntent('!(user.a > 3) && user.b == "x"', (d) => negateRow(d, ctx, [0, 0]))).toBe(
      '(user.a > 3) && user.b == "x"',
    );
  });

  it('says whether the row is negated now', () => {
    const result = negateRow(createDoc('isMemberOfGroup("00gFAKE1") && user.b == "x"'), ctx, [0]);
    expect(result.ok && result.status).toMatchObject({ code: 'negated', on: true });
  });
});

describe('addPart and removePart', () => {
  it('appends an empty text part, and removes a part', () => {
    expect(afterIntent('user.a + "-" == "x"', (d) => addPart(d, ctx, [0, 0]))).toBe(
      'user.a + "-" + "" == "x"',
    );
    expect(afterIntent('user.a + "-" + user.b == "x"', (d) => removePart(d, ctx, [0, 0], 1))).toBe(
      'user.a + user.b == "x"',
    );
  });

  it('leaves the one part standing alone when one of two is removed', () => {
    expect(afterIntent('user.a + user.b == "x"', (d) => removePart(d, ctx, [0, 0], 0))).toBe(
      'user.b == "x"',
    );
  });

  it('adds and removes a string of a String.join, never its separator', () => {
    expect(afterIntent('String.join(" ", user.a) == "x"', (d) => addPart(d, ctx, [0, 0]))).toBe(
      'String.join(" ", user.a, "") == "x"',
    );
    expect(
      afterIntent('String.join(" ", user.a, user.b) == "x"', (d) => removePart(d, ctx, [0, 0], 0)),
    ).toBe('String.join(" ", user.b) == "x"');
  });

  it('refuses what is not joined text', () => {
    expect(refusalOf('user.a == "x"', (d) => addPart(d, ctx, [0, 0]))).toBe('not-joined');
  });
});

describe('removeFallback', () => {
  it('keeps the first value as written', () => {
    expect(afterIntent('appuser.nick  ?:  user.email', (d) => removeFallback(d, mapping, []))).toBe(
      'appuser.nick',
    );
  });

  it('refuses what is not a fallback', () => {
    expect(refusalOf('user.email', (d) => removeFallback(d, mapping, []))).toBe('not-a-fallback');
  });
});

describe('addListItem and removeListItem', () => {
  it('appends an empty item, and removes one', () => {
    expect(afterIntent('Arrays.contains({"a"}, user.d)', (d) => addListItem(d, ctx, [0, 0]))).toBe(
      'Arrays.contains({"a", ""}, user.d)',
    );
    expect(
      afterIntent('Arrays.contains({"a", "b"}, user.d)', (d) => removeListItem(d, ctx, [0, 0], 0)),
    ).toBe('Arrays.contains({"b"}, user.d)');
  });

  it('keeps the last item', () => {
    expect(
      refusalOf('Arrays.contains({"a"}, user.d)', (d) => removeListItem(d, ctx, [0, 0], 0)),
    ).toBe('last-list-item');
  });
});

describe('setMembershipBy', () => {
  it('moves between name kinds keeping the name as written', () => {
    expect(
      afterIntent("isMemberOfGroupName('Sales')", (d) =>
        setMembershipBy(d, ctx, [0], { by: 'nameStartsWith' }),
      ),
    ).toBe("isMemberOfGroupNameStartsWith('Sales')");
  });

  it('writes the name it is given when the row named ids, and keeps a negation', () => {
    expect(
      afterIntent('!isMemberOfGroup("00gFAKE1")', (d) =>
        setMembershipBy(d, ctx, [0], { by: 'nameContains', name: 'Sales' }),
      ),
    ).toBe('!isMemberOfGroupNameContains("Sales")');
  });

  it('rewrites a name row for the ids given', () => {
    expect(
      afterIntent('isMemberOfGroupName("Sales")', (d) =>
        setMembershipBy(d, ctx, [0], { by: 'ids', groupIds: ['00gFAKE1', '00gFAKE2'] }),
      ),
    ).toBe('isMemberOfAnyGroup("00gFAKE1", "00gFAKE2")');
  });

  it('refuses a kind the surface does not offer while its fact is pending', () => {
    expect(
      refusalOf('isMemberOfGroupName("Sales")', (d) =>
        setMembershipBy(d, ctx, [0], { by: 'anyName' }),
      ),
    ).toBe('membership-not-offered');
  });
});
