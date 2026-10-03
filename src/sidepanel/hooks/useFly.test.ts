/**
 * Tests for useFly. jsdom lays nothing out and has no Web Animations API, so the
 * cases pin the **skip** rules — every one of which must resolve without leaving
 * a ghost behind — and one flight with `Element.animate` and the rects stubbed.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useFly } from './useFly';

const rect = (left: number, top: number, size = 40) =>
  ({ left, top, width: size, height: size, right: left + size, bottom: top + size }) as DOMRect;

function element(r: DOMRect): HTMLElement {
  const el = document.createElement('span');
  el.id = 'source-id';
  el.getBoundingClientRect = () => r;
  document.body.appendChild(el);
  return el;
}

function enableMotionScale() {
  const style = document.documentElement.style;
  style.setProperty('--dur-tell', '500ms');
  style.setProperty('--ease-entrance', 'cubic-bezier(0, 0, 0, 1)');
}

describe('useFly', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.style.removeProperty('--dur-tell');
    document.documentElement.style.removeProperty('--ease-entrance');
    document.body.innerHTML = '';
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  });

  it('skips when the motion scale is absent, leaving the page untouched', async () => {
    const { result } = renderHook(() => useFly());
    const from = element(rect(10, 10));
    const to = element(rect(200, 300));
    await result.current(from, to);
    // Only the two ends: no ghost was appended. (renderHook mounts its own div.)
    expect(document.body.querySelectorAll('span')).toHaveLength(2);
  });

  it('skips when an end has no element', async () => {
    enableMotionScale();
    const { result } = renderHook(() => useFly());
    await expect(result.current(element(rect(10, 10)), null)).resolves.toBeUndefined();
  });

  it('skips when the destination is scrolled out of view', async () => {
    enableMotionScale();
    const animate = vi.fn();
    HTMLElement.prototype.animate = animate;
    const { result } = renderHook(() => useFly());
    await result.current(element(rect(10, 10)), element(rect(10, window.innerHeight + 100)));
    expect(animate).not.toHaveBeenCalled();
  });

  it('flies an anonymous ghost and removes it when it lands', async () => {
    enableMotionScale();
    const animate = vi.fn(() => ({ finished: Promise.resolve() }) as unknown as Animation);
    HTMLElement.prototype.animate = animate;
    const { result } = renderHook(() => useFly());
    const from = element(rect(10, 10));
    await result.current(from, element(rect(200, 300)));

    expect(animate).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ duration: 500, easing: 'cubic-bezier(0, 0, 0, 1)' }),
    );
    const ghost = animate.mock.contexts[0] as HTMLElement;
    // A clone must not duplicate an id or reach assistive tech.
    expect(ghost).not.toBe(from);
    expect(ghost.id).toBe('');
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.isConnected).toBe(false);
  });
});
