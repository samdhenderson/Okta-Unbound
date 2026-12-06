/**
 * @module test/factories/randomDraft
 * @description Seeded random expression drafts for the tree printer's round-trip tests.
 *
 * @remarks
 * - Boolean trees up to a depth, mixing ALL/ANY groups, negations, comparisons, ternaries
 *   and nested catalog calls over attributes the corpus users carry.
 * - Every draft is printable by construction: groups have two or more children, and no
 *   string holds both quote characters.
 */

import type { DraftNode } from '../../shared/rules/builder/tree/draft';
import type { SeededRandom } from './seededRandom';

const STRINGS = ['Engineering', "O'Brien", 'say "hi"', 'a\\b', '', 'x y', 'Berlin', '@'];
const STRING_ATTRIBUTES = ['department', 'city', 'title', 'email', 'cost center'];

const literal = (value: string | number | boolean | null): DraftNode => ({
  kind: 'literal',
  value,
});
const attribute = (path: string): DraftNode => ({ kind: 'attribute', source: 'user', path });
const call = (callee: string, ...args: DraftNode[]): DraftNode => ({ kind: 'call', callee, args });

/** A string-valued draft. */
export function randomString(rng: SeededRandom, depth: number): DraftNode {
  const roll = depth <= 0 ? rng.int(0, 1) : rng.int(0, 7);
  const next = (): DraftNode => randomString(rng, depth - 1);
  switch (roll) {
    case 0:
      return attribute(rng.pick(STRING_ATTRIBUTES));
    case 1:
      return literal(rng.pick(STRINGS));
    case 2:
      return call('String.toLowerCase', next());
    case 3:
      return call('String.append', next(), next());
    case 4:
      return call('String.substringBefore', next(), literal(rng.pick(STRINGS)));
    case 5:
      return call('String.join', literal(rng.pick(STRINGS)), next(), next());
    case 6:
      return call('String.replace', next(), literal('a'), next());
    default:
      return {
        kind: 'conditional',
        test: randomBoolean(rng, depth - 1),
        consequent: next(),
        alternate: next(),
      };
  }
}

/** A number-valued draft. */
export function randomNumber(rng: SeededRandom, depth: number): DraftNode {
  const roll = depth <= 0 ? rng.int(0, 1) : rng.int(0, 3);
  switch (roll) {
    case 0:
      return attribute('headcount');
    case 1:
      return literal(rng.pick([0, 3, 42, -1, 2.5]));
    case 2:
      return call('String.len', randomString(rng, depth - 1));
    default:
      return call('Arrays.size', attribute('roles'));
  }
}

/** An array-valued draft. */
function randomArray(rng: SeededRandom): DraftNode {
  return rng.next() < 0.5
    ? attribute('roles')
    : { kind: 'list', items: [literal('admin'), literal(rng.pick(STRINGS))] };
}

/** A boolean-valued draft. */
export function randomBoolean(rng: SeededRandom, depth: number): DraftNode {
  const roll = depth <= 0 ? rng.int(4, 7) : rng.int(0, 9);
  const next = (): DraftNode => randomBoolean(rng, depth - 1);
  switch (roll) {
    case 0:
    case 1: {
      const children = Array.from({ length: rng.int(2, 3) }, next);
      return { kind: 'group', connective: rng.pick(['all', 'any'] as const), children };
    }
    case 2:
      return { kind: 'not', operand: next() };
    case 3:
      return { kind: 'conditional', test: next(), consequent: next(), alternate: next() };
    case 4:
      return {
        kind: 'compare',
        operator: rng.pick(['eq', 'ne'] as const),
        left: randomString(rng, depth - 1),
        right: randomString(rng, depth - 1),
      };
    case 5:
      return {
        kind: 'compare',
        operator: rng.pick(['eq', 'ne', 'lt', 'lte', 'gt', 'gte'] as const),
        left: randomNumber(rng, depth - 1),
        right: randomNumber(rng, depth - 1),
      };
    case 6:
      return call(
        rng.pick(['String.startsWith', 'String.stringContains', 'String.endsWith']),
        randomString(rng, depth - 1),
        literal(rng.pick(STRINGS)),
      );
    case 7:
      return rng.next() < 0.5
        ? call('Arrays.contains', randomArray(rng), literal(rng.pick(STRINGS)))
        : call('isMemberOfAnyGroup', literal('00gFAKE00000000000A1'), literal('Engineering'));
    case 8:
      return attribute('isContractor');
    default:
      return call('Arrays.isEmpty', randomArray(rng));
  }
}

/**
 * Text joined with `+`: two or three parts, each a string draft or, now and then, a nested
 * join.
 */
export function randomConcat(rng: SeededRandom, depth: number): DraftNode {
  const part = (): DraftNode =>
    depth > 0 && rng.next() < 0.25 ? randomConcat(rng, depth - 1) : randomString(rng, depth - 1);
  return { kind: 'concat', parts: Array.from({ length: rng.int(2, 3) }, part) };
}

/** A comparison of joined text with a string, or a test over it. */
export function randomConcatCondition(rng: SeededRandom, depth: number): DraftNode {
  const joined = randomConcat(rng, depth);
  if (rng.next() < 0.2) {
    return call('String.startsWith', joined, literal(rng.pick(STRINGS)));
  }
  return {
    kind: 'compare',
    operator: rng.pick(['eq', 'ne'] as const),
    left: joined,
    right: rng.next() < 0.5 ? literal(rng.pick(STRINGS)) : randomString(rng, depth - 1),
  };
}
