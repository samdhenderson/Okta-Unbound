/**
 * @module shared/appProfiles/profileValues.test
 * @description Canonical attribute values: absent vs empty, arrays as sets,
 * type-strict equality.
 */
import { describe, it, expect } from 'vitest';
import { canonicalValue, sameValue, valueKey } from './profileValues';

describe('canonicalValue', () => {
  it('reads a missing key and an explicit null as the same absent value', () => {
    expect(canonicalValue(undefined)).toBeNull();
    expect(canonicalValue(null)).toBeNull();
  });

  it('keeps an empty string and an empty array distinct from absent', () => {
    expect(canonicalValue('')).toBe('');
    expect(canonicalValue([])).toEqual([]);
    expect(sameValue(canonicalValue(''), canonicalValue(null))).toBe(false);
    expect(sameValue(canonicalValue([]), canonicalValue(null))).toBe(false);
    expect(sameValue(canonicalValue([]), canonicalValue(''))).toBe(false);
  });

  it('treats an array as a set: order and duplicates do not matter', () => {
    expect(canonicalValue(['b', 'a', 'b'])).toEqual(['a', 'b']);
    expect(sameValue(canonicalValue(['x', 'y']), canonicalValue(['y', 'x', 'x']))).toBe(true);
    expect(sameValue(canonicalValue(['x']), canonicalValue(['x', 'y']))).toBe(false);
  });

  it('never equates a string with the number it spells, or an array with its item', () => {
    expect(sameValue(canonicalValue('1'), canonicalValue(1))).toBe(false);
    expect(sameValue(canonicalValue(['a']), canonicalValue('a'))).toBe(false);
    expect(sameValue(canonicalValue(true), canonicalValue('true'))).toBe(false);
  });

  it('compares an object by content regardless of key order, and never as a scalar', () => {
    const a = canonicalValue({ b: 1, a: [2, { c: 3 }] });
    const b = canonicalValue({ a: [2, { c: 3 }], b: 1 });
    expect(sameValue(a, b)).toBe(true);
    expect(valueKey(a)).toMatch(/^json:/);
    expect(sameValue(canonicalValue({}), canonicalValue('{}'))).toBe(false);
  });
});
