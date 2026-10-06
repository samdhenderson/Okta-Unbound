import { describe, expect, it } from 'vitest';
import {
  firstEnabled,
  lastEnabled,
  navigateList,
  reachable,
  settleActive,
  stepEnabled,
} from './listNavigation';

// One flag per entry: `true` = disabled. Entries 1 and 3 are disabled here.
const MIXED = [false, true, false, true, false];

describe('listNavigation', () => {
  it('finds the first and last enabled entries', () => {
    expect(firstEnabled([true, false, false])).toBe(1);
    expect(lastEnabled([false, false, true])).toBe(1);
  });

  it('reports -1 when nothing is enabled', () => {
    expect(firstEnabled([true, true])).toBe(-1);
    expect(lastEnabled([])).toBe(-1);
    expect(stepEnabled([true, true], 0, 1)).toBe(-1);
    expect(navigateList([], -1, 'ArrowDown')).toBe(-1);
  });

  it('skips disabled entries when stepping', () => {
    expect(stepEnabled(MIXED, 0, 1)).toBe(2);
    expect(stepEnabled(MIXED, 2, 1)).toBe(4);
    expect(stepEnabled(MIXED, 4, -1)).toBe(2);
  });

  it('wraps at both ends', () => {
    expect(stepEnabled(MIXED, 4, 1)).toBe(0);
    expect(stepEnabled(MIXED, 0, -1)).toBe(4);
  });

  it('enters from nothing active: down lands first, up lands last', () => {
    expect(stepEnabled(MIXED, -1, 1)).toBe(0);
    expect(stepEnabled(MIXED, -1, -1)).toBe(4);
  });

  it('stays put when the active entry is the only enabled one', () => {
    expect(stepEnabled([true, false, true], 1, 1)).toBe(1);
  });

  it('maps navigation keys and ignores everything else', () => {
    expect(navigateList(MIXED, 0, 'ArrowDown')).toBe(2);
    expect(navigateList(MIXED, 2, 'ArrowUp')).toBe(0);
    expect(navigateList([true, false, false, true], 2, 'Home')).toBe(1);
    expect(navigateList([true, false, false, true], 1, 'End')).toBe(2);
    expect(navigateList(MIXED, 0, 'Enter')).toBeNull();
    expect(navigateList(MIXED, 0, 'a')).toBeNull();
  });

  it('reaches every entry when navigating with reachable()', () => {
    const stops = reachable(MIXED);
    expect(stops).toEqual([false, false, false, false, false]);
    expect(stepEnabled(stops, 0, 1)).toBe(1);
    expect(stepEnabled(stops, 0, -1)).toBe(4);
    expect(navigateList(stops, 2, 'End')).toBe(4);
    expect(settleActive(stops, 1)).toBe(1);
    expect(settleActive(reachable([true, true]), -1)).toBe(0);
  });

  it('settles an index that went stale to the first enabled entry', () => {
    expect(settleActive(MIXED, 2)).toBe(2);
    expect(settleActive(MIXED, 1)).toBe(0);
    expect(settleActive(MIXED, 9)).toBe(0);
    expect(settleActive([true], 0)).toBe(-1);
  });
});
