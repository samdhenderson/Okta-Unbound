/**
 * @module test/factories/seededRandom
 * @description A small seeded pseudo-random generator for property-style tests.
 *
 * @remarks
 * - A generated case set is the same on every run, so a failure names the seed that
 *   reproduces it.
 * - No dependency: mulberry32 over a 32-bit state.
 */

/** A deterministic random source. */
export type SeededRandom = {
  /** A float in `[0, 1)`. */
  next(): number;
  /** An integer in `[min, max]`, both inclusive. */
  int(min: number, max: number): number;
  /** One element of a non-empty array. */
  pick<T>(items: readonly T[]): T;
  /** A string of `length` characters drawn from `alphabet` (a list of code-point strings). */
  string(alphabet: readonly string[], length: number): string;
};

/**
 * A seeded generator. The same seed always yields the same sequence.
 *
 * @param seed - Any 32-bit integer.
 * @returns The generator.
 */
export function seededRandom(seed: number): SeededRandom {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)];
  const string = (alphabet: readonly string[], length: number): string =>
    Array.from({ length }, () => pick(alphabet)).join('');
  return { next, int, pick, string };
}
