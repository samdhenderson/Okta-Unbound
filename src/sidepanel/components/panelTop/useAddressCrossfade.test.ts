/**
 * The crossfade's swap logic. jsdom has no stylesheet, so every swap here takes
 * the instant path — the path a rapid run of key changes used to wedge.
 */
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAddressCrossfade } from './useAddressCrossfade';

describe('useAddressCrossfade', () => {
  it('shows the live value when the key is unchanged', () => {
    const { result, rerender } = renderHook(({ k, v }) => useAddressCrossfade(k, v), {
      initialProps: { k: 'a', v: 'one' },
    });
    rerender({ k: 'a', v: 'two' });
    expect(result.current).toEqual({ shown: 'two', fading: false });
  });

  it('lands on the newest place after the key changes twice in a row', () => {
    const { result, rerender } = renderHook(({ k, v }) => useAddressCrossfade(k, v), {
      initialProps: { k: 'rules', v: 'Rules' },
    });
    rerender({ k: 'groups', v: 'Groups' });
    rerender({ k: 'groups/g1', v: 'Groups › Engineering' });
    expect(result.current).toEqual({ shown: 'Groups › Engineering', fading: false });
  });
});
