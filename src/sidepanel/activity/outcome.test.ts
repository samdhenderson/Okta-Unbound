/**
 * Unit tests for the outcome class: what `outcome.result` says about whether an event landed.
 */
import { describe, it, expect } from 'vitest';
import { didNotLand, outcomeClassOf, OUTCOME_WORD } from './outcome';

describe('outcomeClassOf', () => {
  it.each([
    ['FAILURE', 'refused'],
    ['DENY', 'refused'],
    ['SUCCESS', 'landed'],
    ['ALLOW', 'landed'],
    ['SKIPPED', 'other'],
    ['UNKNOWN', 'other'],
    ['success', 'other'],
  ])('reads %s as %s', (result, expected) => {
    expect(outcomeClassOf(result)).toBe(expected);
  });

  it('reads no result as absent', () => {
    expect(outcomeClassOf(null)).toBeNull();
    expect(outcomeClassOf(undefined)).toBeNull();
    expect(outcomeClassOf('')).toBeNull();
  });
});

describe('didNotLand', () => {
  it('counts refused and other, and treats absent as landed', () => {
    expect(didNotLand('refused')).toBe(true);
    expect(didNotLand('other')).toBe(true);
    expect(didNotLand('landed')).toBe(false);
    expect(didNotLand(null)).toBe(false);
  });
});

describe('OUTCOME_WORD', () => {
  it('has one word per class that names a verdict', () => {
    expect(OUTCOME_WORD).toEqual({ refused: 'Refused', landed: 'Succeeded' });
  });
});
