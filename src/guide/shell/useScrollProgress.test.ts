/**
 * Tests for `trackProgress`, the arithmetic every scrubbed piece of the guide
 * reads the page through. The listener half of `useScrollProgress` is exercised
 * through `useShowPlayer`'s scrubbed tests.
 */
import { describe, it, expect } from 'vitest';
import { trackProgress } from './useScrollProgress';

describe('trackProgress', () => {
  it('reads 0 until the track reaches the top of the viewport', () => {
    expect(trackProgress(120, 3000, 800)).toBe(0);
    expect(trackProgress(0, 3000, 800)).toBe(0);
  });

  it('reads how far through its own scroll the page is', () => {
    // 3000 tall in an 800 viewport: 2200 of travel.
    expect(trackProgress(-1100, 3000, 800)).toBe(0.5);
  });

  it('reads 1 once the track has been scrolled through, and stays there', () => {
    expect(trackProgress(-2200, 3000, 800)).toBe(1);
    expect(trackProgress(-5000, 3000, 800)).toBe(1);
  });

  it('treats a track no taller than the viewport as done once its top is reached', () => {
    expect(trackProgress(10, 600, 800)).toBe(0);
    expect(trackProgress(0, 600, 800)).toBe(1);
  });
});
