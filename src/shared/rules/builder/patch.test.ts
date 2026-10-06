/**
 * @module shared/rules/builder/patch.test
 * @description Pins text patching: an empty set is byte-exact identity, bytes
 * outside every patch survive untouched whatever order the patches arrive in,
 * and an overlapping or out-of-range set is refused with a typed reason.
 */

import { describe, expect, it } from 'vitest';
import { seededRandom, type SeededRandom } from '../../../test/factories/seededRandom';
import { applyPatches, type TextPatch } from './patch';

/** Characters for generated sources — whitespace-heavy, multi-unit, and quote-bearing. */
const SOURCE_ALPHABET = [
  ' ',
  ' ',
  '\t',
  '\n',
  '\r\n',
  'a',
  'Z',
  '.',
  '"',
  "'",
  '\\',
  '(',
  ')',
  '=',
  '&',
  '🙂',
  'é',
];

/** Disjoint, sorted, random patches over a text of `length` characters. */
function disjointPatches(random: SeededRandom, length: number): TextPatch[] {
  const patches: TextPatch[] = [];
  let cursor = 0;
  while (cursor <= length && random.next() < 0.7) {
    const start = random.int(cursor, length);
    const end = random.int(start, Math.min(length, start + 5));
    const text = random.string(['x', 'y', ' ', '"q"', ''], random.int(0, 3));
    patches.push({ start, end, text });
    // Step past the patch; a zero-width patch steps one further so two
    // insertions never share an offset.
    cursor = end === start ? end + 1 : end;
  }
  return patches;
}

/** Fisher–Yates on a copy, driven by the seeded source. */
function shuffled<T>(random: SeededRandom, items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = random.int(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

describe('applyPatches', () => {
  it('returns any source byte-for-byte for an empty patch set', () => {
    const fixed = ['', '   ', '\r\n\t \n', 'user.a ==', '((((', 'user.a == "x"   ', '"unclosed'];
    const random = seededRandom(11);
    const generated = Array.from({ length: 300 }, () =>
      random.string(SOURCE_ALPHABET, random.int(0, 40)),
    );
    for (const source of [...fixed, ...generated]) {
      expect(applyPatches(source, [])).toEqual({ ok: true, text: source });
    }
  });

  it('leaves every byte outside the patches unchanged, in any patch order', () => {
    for (const seed of [3, 5, 8, 13]) {
      const random = seededRandom(seed);
      for (let i = 0; i < 200; i++) {
        const source = random.string(SOURCE_ALPHABET, random.int(0, 30));
        const patches = disjointPatches(random, source.length);
        // Oracle, built left to right: the gaps between patches, verbatim,
        // interleaved with the replacement texts.
        let expected = '';
        let cursor = 0;
        for (const patch of patches) {
          expected += source.slice(cursor, patch.start) + patch.text;
          cursor = patch.end;
        }
        expected += source.slice(cursor);
        const label = `seed ${seed} #${i}`;
        expect(applyPatches(source, patches), label).toEqual({ ok: true, text: expected });
        expect(applyPatches(source, shuffled(random, patches)), label).toEqual({
          ok: true,
          text: expected,
        });
      }
    }
  });

  it('applies abutting replacements', () => {
    const patches = [
      { start: 2, end: 4, text: 'CD' },
      { start: 0, end: 2, text: 'AB' },
    ];
    expect(applyPatches('abcdef', patches)).toEqual({ ok: true, text: 'ABCDef' });
  });

  it('lands an insertion at a replacement start before the replacement', () => {
    const patches = [
      { start: 2, end: 4, text: 'CD' },
      { start: 2, end: 2, text: '+' },
    ];
    expect(applyPatches('abcdef', patches)).toEqual({ ok: true, text: 'ab+CDef' });
  });

  it('refuses overlapping replacements, naming both', () => {
    const patches = [
      { start: 2, end: 5, text: 'x' },
      { start: 0, end: 3, text: 'y' },
    ];
    expect(applyPatches('abcdef', patches)).toEqual({
      ok: false,
      reason: 'overlap',
      patches: [1, 0],
    });
  });

  it('refuses an insertion inside a replacement', () => {
    const patches = [
      { start: 1, end: 4, text: 'x' },
      { start: 2, end: 2, text: 'y' },
    ];
    expect(applyPatches('abcdef', patches)).toMatchObject({ ok: false, reason: 'overlap' });
  });

  it('refuses two insertions at one offset, whose order would be a guess', () => {
    const patches = [
      { start: 3, end: 3, text: 'x' },
      { start: 3, end: 3, text: 'y' },
    ];
    expect(applyPatches('abcdef', patches)).toMatchObject({ ok: false, reason: 'overlap' });
  });

  it.each<[string, TextPatch]>([
    ['a negative start', { start: -1, end: 1, text: '' }],
    ['an end past the source', { start: 0, end: 7, text: '' }],
    ['a start after its end', { start: 4, end: 2, text: '' }],
    ['a fractional offset', { start: 1.5, end: 2, text: '' }],
  ])('refuses %s as out of range', (_label, bad) => {
    const patches = [{ start: 0, end: 1, text: 'A' }, bad];
    expect(applyPatches('abcdef', patches)).toEqual({
      ok: false,
      reason: 'out-of-range',
      patches: [1],
    });
  });
});
