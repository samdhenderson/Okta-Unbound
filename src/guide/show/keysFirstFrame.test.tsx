/**
 * Which frame the overture's title paints first.
 *
 * A clock driven piece has two right first frames. If its clock is going to run,
 * the first frame is the start of the run, and the piece holds it until it is
 * scrolled to. If the clock is not going to run, the first frame is the settled
 * picture, because nothing is coming to put it there.
 *
 * Both components used to paint the settled picture either way, so with motion on
 * a reader watched the finished logo arrive whole and then vanish to build
 * itself. `willAnimate` is the one answer both the paint and the clock read, and
 * this is where it is pinned on the paint side: the clock's own conditions are
 * `motion.test.ts`.
 *
 * The third case is the two of them disagreeing. `willAnimate` reads the motion
 * scale out of the stylesheet, so its answer depends on when it is asked: where
 * the stylesheet lands late (a dev build that injects it, a cold extension page)
 * the layout effect reads no scale and paints the still, and the clock effect,
 * which runs after the first paint, reads one and arms. That left the card
 * holding the finished picture with a clock armed behind it, and a reader who
 * scrolled to it watched the logo vanish and build itself. The clock effect owns
 * the pose for that reason, and the last case here is what pins it.
 *
 * jsdom gives all three honestly. It parses no stylesheet, so the motion scale is
 * absent unless a case declares it, and it has no `IntersectionObserver` unless a
 * case supplies one. Those are the same two conditions the real page turns on, so
 * no branch has to be faked.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import KeysMark from './KeysMark';
import KeysTitle from './KeysTitle';
import { transformOf } from './keysFrame';
import { arrivalAt, settledPoses } from './keysGeometry';

/** The transform the first key carries, which is what a pose comes down to. */
const firstKey = (container: HTMLElement): string | null =>
  container.querySelector('path')?.getAttribute('transform') ?? null;

/** Turn the motion scale and an observer on, the way a real page has them. */
function withMotion() {
  document.documentElement.style.setProperty('--dur-tell', '400ms');
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
}

afterEach(() => {
  document.documentElement.style.removeProperty('--dur-tell');
  vi.unstubAllGlobals();
});

describe('the first frame, with no clock coming', () => {
  it('the mark is settled, because nothing is going to build it', () => {
    const { container } = render(<KeysMark />);
    expect(firstKey(container)).toBe(transformOf(settledPoses()[0]!));
  });

  it('the card is settled, for the same reason', () => {
    const { container } = render(<KeysTitle text="Okta, unbound." passage={<p>A passage.</p>} />);
    expect(firstKey(container)).toBe(transformOf(settledPoses()[0]!));
  });
});

describe('the first frame, with a clock about to run', () => {
  it('the mark holds the pose the build starts from, not the finished logo', () => {
    withMotion();
    const { container } = render(<KeysMark />);
    expect(firstKey(container)).toBe(transformOf(arrivalAt(0)[0]!));
    expect(firstKey(container)).not.toBe(transformOf(settledPoses()[0]!));
  });

  it('the card holds its own first pose, and keeps the passage waiting', () => {
    withMotion();
    const { container } = render(<KeysTitle text="Okta, unbound." passage={<p>A passage.</p>} />);
    expect(firstKey(container)).not.toBe(transformOf(settledPoses()[0]!));
    // The passage arrives with the run, so before it starts there is nothing
    // under the title yet.
    expect(container.querySelector('.guide-card')?.getAttribute('data-passage')).toBe('waiting');
  });
});

describe('the first frame, when the two effects disagree', () => {
  /**
   * Hide the motion scale from the first read only. The layout effect asks once
   * and the clock effect asks next, so this is exactly the ordering a stylesheet
   * arriving between the two produces, without having to race one.
   */
  function scaleArrivesLate() {
    document.documentElement.style.setProperty('--dur-tell', '400ms');
    const real = window.getComputedStyle.bind(window);
    let asked = 0;
    vi.stubGlobal('getComputedStyle', (el: Element, ps?: string | null) => {
      const style = real(el, ps);
      if (el !== document.documentElement) return style;
      return {
        ...style,
        getPropertyValue: (name: string) =>
          name === '--dur-tell' && asked++ === 0 ? '' : style.getPropertyValue(name),
      } as CSSStyleDeclaration;
    });
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
  }

  it('the card holds the pose its clock will run from, not the still it guessed', () => {
    scaleArrivesLate();
    const { container } = render(<KeysTitle text="Okta, unbound." passage={<p>A passage.</p>} />);
    expect(firstKey(container)).not.toBe(transformOf(settledPoses()[0]!));
  });

  it('the mark does the same', () => {
    scaleArrivesLate();
    const { container } = render(<KeysMark />);
    expect(firstKey(container)).toBe(transformOf(arrivalAt(0)[0]!));
  });
});
