/**
 * Tests for usePinFloor.
 *
 * The arithmetic is pinned through {@link pinReach}; the hook is driven with stubbed
 * geometry, because jsdom has no layout. What matters is the invariant the floor
 * protects: once the header pins, the page must still be able to scroll past the pin
 * line and down to where the strip parks, however little it overflowed.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { pinReach, usePinFloor } from './usePinFloor';

/** Stub an element's box. */
const place = (node: HTMLElement, top: number, height = 0, rendered = true) => {
  node.getBoundingClientRect = () => ({ top, height }) as DOMRect;
  node.getClientRects = () => (rendered ? [{}] : []) as unknown as DOMRectList;
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('pinReach', () => {
  it('reaches the strip’s parking line — its distance below the header', () => {
    // The group rung measured in Chrome at 360px: 94px of header, the strip 12px under it.
    expect(pinReach({ pinLine: 0, headerHeight: 94, dockTops: [106] })).toBe(12);
  });

  it('gives the same reach in any frame of the collapse', () => {
    // The strip rides up with the header's bottom edge, so the difference holds.
    expect(pinReach({ pinLine: 0, headerHeight: 41, dockTops: [53] })).toBe(12);
    expect(pinReach({ pinLine: 0, headerHeight: 0, dockTops: [12] })).toBe(12);
  });

  it('reaches one pixel past the pin line when nothing parks under the header', () => {
    expect(pinReach({ pinLine: 0, headerHeight: 32, dockTops: [] })).toBe(1);
    expect(pinReach({ pinLine: 8, headerHeight: 32, dockTops: [] })).toBe(9);
  });

  it('never falls short of the pin line, even with a strip flush under the header', () => {
    expect(pinReach({ pinLine: 0, headerHeight: 94, dockTops: [94] })).toBe(1);
  });

  it('rounds a fractional reach up, so the strip can park all the way', () => {
    expect(pinReach({ pinLine: 0, headerHeight: 93.5, dockTops: [105.75] })).toBe(13);
  });
});

describe('usePinFloor', () => {
  const setup = () => {
    const scope = document.createElement('div');
    scope.setAttribute('data-header-scope', '');
    const sentinel = document.createElement('div');
    const header = document.createElement('div');
    const strip = document.createElement('div');
    strip.className = 'dock-sentinel';
    scope.append(sentinel, header, strip);
    document.body.append(scope);
    place(scope, 0);
    place(sentinel, 0);
    place(header, 0, 94);
    place(strip, 106);
    return { scope, sentinel, header, strip };
  };

  const run = (els: ReturnType<typeof setup>, pinned: boolean, rung = 'groups/00gFAKE1') =>
    renderHook(
      (props: { pinned: boolean; rung: string }) =>
        usePinFloor(
          { current: els.sentinel },
          { current: els.header },
          { ...props, scopeSelector: '[data-header-scope]' },
        ),
      { initialProps: { pinned, rung } },
    );

  it('floors nothing while the header is not pinned', () => {
    const els = setup();
    run(els, false);
    expect(els.scope.style.minHeight).toBe('');
  });

  it('floors the scope at a scrollport plus the reach, and stops it shrinking below that', () => {
    const els = setup();
    run(els, true);
    expect(els.scope.style.minHeight).toBe('calc(100% + 12px)');
    expect(els.scope.style.flexShrink).toBe('0');
  });

  it('releases the floor when the header un-pins', () => {
    const els = setup();
    const hook = run(els, true);
    hook.rerender({ pinned: false, rung: 'groups/00gFAKE1' });
    expect(els.scope.style.minHeight).toBe('');
    expect(els.scope.style.flexShrink).toBe('');
  });

  it('drops the floor when the rung changes under the pinned header', () => {
    // Opening a group from a scrolled list: the header is still pinned when the list
    // goes, and a floor held over from the list would keep the new rung scrolled past
    // its facts instead of letting it open at the top.
    const els = setup();
    const hook = run(els, true, 'groups');
    hook.rerender({ pinned: true, rung: 'groups/00gFAKE1' });
    expect(els.scope.style.minHeight).toBe('');
  });

  it('floors the new rung once the header pins on it', () => {
    const els = setup();
    const hook = run(els, true, 'groups');
    hook.rerender({ pinned: true, rung: 'groups/00gFAKE1' });
    hook.rerender({ pinned: false, rung: 'groups/00gFAKE1' });
    hook.rerender({ pinned: true, rung: 'groups/00gFAKE1' });
    expect(els.scope.style.minHeight).toBe('calc(100% + 12px)');
  });

  it('ignores a strip on a hidden rung', () => {
    const els = setup();
    place(els.strip, 400, 0, false);
    run(els, true);
    expect(els.scope.style.minHeight).toBe('calc(100% + 1px)');
  });

  it('adds the strip’s published rung step to its parking line', () => {
    const els = setup();
    // Set on the sentinel itself: jsdom does not inherit custom properties from the rung.
    els.strip.style.setProperty('--dock-offset', '16px');
    run(els, true);
    expect(els.scope.style.minHeight).toBe('calc(100% + 28px)');
  });
});
