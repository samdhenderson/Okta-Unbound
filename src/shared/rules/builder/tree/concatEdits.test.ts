/**
 * Tests for the concatenation edits by example: where a new part lands and the
 * parentheses it gets, a removal that takes one `+` and collapses a pair, a move
 * that swaps two parts as written, and the refusals. The corpus property lives
 * in `edits.corpus.test`.
 */
import { describe, expect, it } from 'vitest';
import { createDoc, type RuleDoc } from '../document';
import { applyPatches } from '../patch';
import { insertPart, movePart, removePart } from './concatEdits';
import type { DraftNode } from './draft';
import type { TreeEditContext, TreeEditResult } from './editKit';

const ctx: TreeEditContext = { surface: 'groupRule' };
const NAME = 'user.firstName + " " + user.lastName == "Ann Lee"';
const CONCAT = [0, 0];

/** The edited text, asserting the edit was accepted. */
function edited(source: string, edit: (doc: RuleDoc) => TreeEditResult): string {
  const result = edit(createDoc(source));
  if (!result.ok) throw new Error(`edit refused: ${result.reason}`);
  const applied = applyPatches(source, result.patches);
  if (!applied.ok) throw new Error('patches refused');
  return applied.text;
}

/** The refusal code of an edit, or `accepted`. */
function refusal(source: string, edit: (doc: RuleDoc) => TreeEditResult): string {
  const result = edit(createDoc(source));
  return result.ok ? 'accepted' : result.reason;
}

const attr = (path: string): DraftNode => ({ kind: 'attribute', source: 'user', path });
const lit = (value: string): DraftNode => ({ kind: 'literal', value });

describe('insertPart', () => {
  it('appends, prepends and inserts a part joined with +', () => {
    expect(edited(NAME, (doc) => insertPart(doc, ctx, CONCAT, 3, lit('!')))).toBe(
      'user.firstName + " " + user.lastName + "!" == "Ann Lee"',
    );
    expect(edited(NAME, (doc) => insertPart(doc, ctx, CONCAT, 0, lit('Dr ')))).toBe(
      '"Dr " + user.firstName + " " + user.lastName == "Ann Lee"',
    );
    expect(edited(NAME, (doc) => insertPart(doc, ctx, CONCAT, 2, attr('middleName')))).toBe(
      'user.firstName + " " + user.middleName + user.lastName == "Ann Lee"',
    );
  });

  it('parenthesises a part that would not hold its place alone', () => {
    const nested: DraftNode = { kind: 'concat', parts: [attr('a'), attr('b')] };
    expect(edited('user.x + user.y == "z"', (doc) => insertPart(doc, ctx, CONCAT, 1, nested))).toBe(
      'user.x + (user.a + user.b) + user.y == "z"',
    );
  });

  it('refuses a node that is not a concatenation, and a position past either end', () => {
    expect(refusal(NAME, (doc) => insertPart(doc, ctx, [0], 0, attr('a')))).toBe('not-a-concat');
    expect(refusal(NAME, (doc) => insertPart(doc, ctx, CONCAT, 4, attr('a')))).toBe(
      'index-out-of-range',
    );
    expect(refusal(NAME, (doc) => insertPart(doc, ctx, CONCAT, -1, attr('a')))).toBe(
      'index-out-of-range',
    );
  });
});

describe('removePart', () => {
  it('takes one + with the part', () => {
    expect(edited(NAME, (doc) => removePart(doc, ctx, CONCAT, 1))).toBe(
      'user.firstName + user.lastName == "Ann Lee"',
    );
    expect(edited(NAME, (doc) => removePart(doc, ctx, CONCAT, 0))).toBe(
      '" " + user.lastName == "Ann Lee"',
    );
    expect(edited(NAME, (doc) => removePart(doc, ctx, CONCAT, 2))).toBe(
      'user.firstName + " " == "Ann Lee"',
    );
  });

  it('leaves the other part standing alone when two become one', () => {
    expect(edited('user.a + user.b == "x"', (doc) => removePart(doc, ctx, CONCAT, 0))).toBe(
      'user.b == "x"',
    );
  });

  it('refuses a position with no part, and a node that is not a concatenation', () => {
    expect(refusal(NAME, (doc) => removePart(doc, ctx, CONCAT, 3))).toBe('index-out-of-range');
    expect(refusal(NAME, (doc) => removePart(doc, ctx, [0], 0))).toBe('not-a-concat');
  });
});

describe('movePart', () => {
  it('swaps a part with its neighbour, each kept as written', () => {
    expect(edited(NAME, (doc) => movePart(doc, ctx, CONCAT, 2, 'up'))).toBe(
      'user.firstName + user.lastName + " " == "Ann Lee"',
    );
    expect(edited(NAME, (doc) => movePart(doc, ctx, CONCAT, 0, 'down'))).toBe(
      '" " + user.firstName + user.lastName == "Ann Lee"',
    );
  });

  it('refuses a move past either end', () => {
    expect(refusal(NAME, (doc) => movePart(doc, ctx, CONCAT, 0, 'up'))).not.toBe('accepted');
    expect(refusal(NAME, (doc) => movePart(doc, ctx, CONCAT, 2, 'down'))).not.toBe('accepted');
    expect(refusal(NAME, (doc) => movePart(doc, ctx, CONCAT, 5, 'up'))).toBe('index-out-of-range');
  });
});
