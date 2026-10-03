/**
 * @module sidepanel/hooks/useCommandPalette.test
 * @description The panel's one ⌘K / Ctrl+K listener: which presses count as the chord.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCommandPalette } from './useCommandPalette';

function press(init: globalThis.KeyboardEventInit): globalThis.KeyboardEvent {
  const event = new globalThis.KeyboardEvent('keydown', { cancelable: true, ...init });
  window.dispatchEvent(event);
  return event;
}

describe('useCommandPalette', () => {
  it('fires on ⌘K and on Ctrl+K, and keeps the browser from taking the chord', () => {
    const onChord = vi.fn();
    renderHook(() => useCommandPalette({ onChord }));

    expect(press({ key: 'k', metaKey: true }).defaultPrevented).toBe(true);
    press({ key: 'K', ctrlKey: true });
    expect(onChord).toHaveBeenCalledTimes(2);
  });

  it('ignores a bare K, an Alt chord, and auto-repeat', () => {
    const onChord = vi.fn();
    renderHook(() => useCommandPalette({ onChord }));

    press({ key: 'k' });
    press({ key: 'k', metaKey: true, altKey: true });
    press({ key: 'k', metaKey: true, repeat: true });
    expect(onChord).not.toHaveBeenCalled();
  });

  it('calls the latest handler without re-binding, and stops listening on unmount', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, unmount } = renderHook(({ onChord }) => useCommandPalette({ onChord }), {
      initialProps: { onChord: first },
    });

    rerender({ onChord: second });
    press({ key: 'k', metaKey: true });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    unmount();
    press({ key: 'k', metaKey: true });
    expect(second).toHaveBeenCalledTimes(1);
  });
});
