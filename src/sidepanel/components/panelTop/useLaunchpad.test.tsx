import React from 'react';
import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAUNCHPAD_LEAVE_GRACE_MS, LAUNCHPAD_OPEN_INTENT_MS, useLaunchpad } from './useLaunchpad';

describe('useLaunchpad timers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens after the pointer rests on the mark for the intent delay', () => {
    const { result } = renderHook(() => useLaunchpad());
    act(() => result.current.markHandlers.onPointerEnter());
    act(() => vi.advanceTimersByTime(LAUNCHPAD_OPEN_INTENT_MS - 1));
    expect(result.current.isOpen).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.isOpen).toBe(true);
  });

  it('does not open when the pointer leaves the mark before the intent delay', () => {
    const { result } = renderHook(() => useLaunchpad());
    act(() => result.current.markHandlers.onPointerEnter());
    act(() => vi.advanceTimersByTime(LAUNCHPAD_OPEN_INTENT_MS - 20));
    act(() => result.current.markHandlers.onPointerLeave());
    act(() => vi.advanceTimersByTime(LAUNCHPAD_OPEN_INTENT_MS));
    expect(result.current.isOpen).toBe(false);
  });

  it('does not open on hover while disabled', () => {
    const { result } = renderHook(() => useLaunchpad({ disabled: true }));
    act(() => result.current.markHandlers.onPointerEnter());
    act(() => vi.advanceTimersByTime(LAUNCHPAD_OPEN_INTENT_MS));
    act(() => result.current.markHandlers.onClick());
    expect(result.current.isOpen).toBe(false);
  });

  it('closes after the leave grace when the pointer leaves an idle menu', () => {
    const { result } = renderHook(() => useLaunchpad());
    act(() => result.current.open());
    act(() => result.current.chromeHandlers.onPointerLeave());
    act(() => vi.advanceTimersByTime(LAUNCHPAD_LEAVE_GRACE_MS - 1));
    expect(result.current.isOpen).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.isOpen).toBe(false);
  });

  it('stays open when the pointer comes back within the grace', () => {
    const { result } = renderHook(() => useLaunchpad());
    act(() => result.current.open());
    act(() => result.current.chromeHandlers.onPointerLeave());
    act(() => vi.advanceTimersByTime(LAUNCHPAD_LEAVE_GRACE_MS - 50));
    act(() => result.current.chromeHandlers.onPointerEnter());
    act(() => vi.advanceTimersByTime(LAUNCHPAD_LEAVE_GRACE_MS));
    expect(result.current.isOpen).toBe(true);
  });

  it('stays open on pointer leave in search mode, even with the box cleared', () => {
    const { result } = renderHook(() => useLaunchpad());
    act(() => result.current.open());
    act(() => result.current.setQuery('eng'));
    act(() => result.current.setQuery(''));
    act(() => result.current.chromeHandlers.onPointerLeave());
    act(() => vi.advanceTimersByTime(LAUNCHPAD_LEAVE_GRACE_MS * 2));
    expect(result.current.isOpen).toBe(true);
  });

  it('stays open on pointer leave while the search field has focus', () => {
    const { result } = renderHook(() => useLaunchpad());
    act(() => result.current.open());
    act(() => result.current.onInputFocusChange(true));
    act(() => result.current.chromeHandlers.onPointerLeave());
    act(() => vi.advanceTimersByTime(LAUNCHPAD_LEAVE_GRACE_MS * 2));
    expect(result.current.isOpen).toBe(true);
  });

  it('cancels a pending close when typing starts during the grace', () => {
    const { result } = renderHook(() => useLaunchpad());
    act(() => result.current.open());
    act(() => result.current.chromeHandlers.onPointerLeave());
    act(() => vi.advanceTimersByTime(LAUNCHPAD_LEAVE_GRACE_MS / 2));
    act(() => result.current.setQuery('e'));
    act(() => vi.advanceTimersByTime(LAUNCHPAD_LEAVE_GRACE_MS));
    expect(result.current.isOpen).toBe(true);
  });
});

describe('useLaunchpad state', () => {
  it('resets query, search mode and highlight on close', () => {
    const { result } = renderHook(() => useLaunchpad());
    act(() => result.current.open());
    act(() => result.current.setQuery('eng'));
    act(() => result.current.moveHighlight(1, 3));
    expect(result.current.highlightFor(3)).toBe(1);
    act(() => result.current.close());
    act(() => result.current.open());
    expect(result.current.query).toBe('');
    expect(result.current.searching).toBe(false);
    expect(result.current.highlightFor(3)).toBe(0);
  });

  it('clamps the highlight it reports to the current row count', () => {
    const { result } = renderHook(() => useLaunchpad());
    act(() => result.current.open());
    act(() => result.current.setQuery('e'));
    act(() => result.current.moveHighlight(1, 9));
    act(() => result.current.moveHighlight(1, 9));
    expect(result.current.highlightFor(9)).toBe(2);
    expect(result.current.highlightFor(2)).toBe(1);
  });
});

/** A minimal host wiring the hook's refs to real elements. */
const Host: React.FC = () => {
  // Destructured: a ref read off a bag makes the whole bag a ref to the compiler.
  const { attachMark, attachMenu, attachInput, isOpen, markHandlers, close } = useLaunchpad();
  return (
    <div>
      <button type="button" ref={attachMark} aria-expanded={isOpen} {...markHandlers}>
        Mark
      </button>
      {isOpen && (
        <div ref={attachMenu} role="menu" aria-label="Menu">
          <input type="search" aria-label="Search Okta" ref={attachInput} />
          <button type="button" role="menuitem" onClick={close}>
            Close
          </button>
        </div>
      )}
    </div>
  );
};

describe('useLaunchpad focus', () => {
  it('opens from Enter on the mark with the caret in the search field', () => {
    render(<Host />);
    const mark = screen.getByRole('button', { name: 'Mark' });
    mark.focus();
    act(() => {
      mark.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(screen.getByRole('searchbox', { name: 'Search Okta' })).toHaveFocus();
  });

  it('opens from a click without moving focus into the field', () => {
    render(<Host />);
    const mark = screen.getByRole('button', { name: 'Mark' });
    act(() => mark.click());
    expect(mark).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('searchbox', { name: 'Search Okta' })).not.toHaveFocus();
  });

  it('hands focus back to the mark when it closes with focus inside', () => {
    render(<Host />);
    const mark = screen.getByRole('button', { name: 'Mark' });
    mark.focus();
    act(() => {
      mark.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    });
    act(() => screen.getByRole('menuitem', { name: 'Close' }).click());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(mark).toHaveFocus();
  });
});
