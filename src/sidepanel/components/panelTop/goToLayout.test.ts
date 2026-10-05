import { describe, expect, it } from 'vitest';
import { balancedRows, tilesPerRow } from './goToLayout';

describe('balancedRows', () => {
  it('spreads tiles over the fewest rows instead of filling the first', () => {
    expect(balancedRows(9, 5)).toEqual([5, 4]);
    expect(balancedRows(6, 5)).toEqual([3, 3]);
    expect(balancedRows(11, 5)).toEqual([4, 4, 3]);
    expect(balancedRows(10, 4)).toEqual([4, 3, 3]);
    expect(balancedRows(9, 4)).toEqual([3, 3, 3]);
  });

  it('keeps every row within one tile of the others, and inside the width', () => {
    for (let count = 1; count <= 24; count++) {
      for (let max = 1; max <= 8; max++) {
        const rows = balancedRows(count, max);
        expect(rows.reduce((sum, n) => sum + n, 0)).toBe(count);
        expect(rows.length).toBe(Math.ceil(count / max));
        expect(Math.max(...rows) - Math.min(...rows)).toBeLessThanOrEqual(1);
        expect(Math.max(...rows)).toBeLessThanOrEqual(max);
      }
    }
  });

  it('lays out one row when everything fits', () => {
    expect(balancedRows(4, 5)).toEqual([4]);
  });

  it('lays out nothing for no tiles', () => {
    expect(balancedRows(0, 5)).toEqual([]);
  });
});

describe('tilesPerRow', () => {
  it('counts the gaps between tiles, not after the last', () => {
    // Four 60px tiles and three 6px gaps are exactly 258px.
    expect(tilesPerRow(258)).toBe(4);
    expect(tilesPerRow(257)).toBe(3);
  });

  it('never returns fewer than one', () => {
    expect(tilesPerRow(10)).toBe(1);
  });
});
