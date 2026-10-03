/**
 * Tests for the motion-token reader: it reports the scale only when the
 * stylesheet declared it, and parses both `ms` and `s` lengths.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { motionAvailable, readDurationMs, readEasing } from './motion';

const root = document.documentElement.style;

describe('theme/motion', () => {
  afterEach(() => {
    root.removeProperty('--dur-tell');
    root.removeProperty('--stagger-word');
    root.removeProperty('--ease-entrance');
    document.body.innerHTML = '';
  });

  it('reports no motion when the scale is absent, as in jsdom', () => {
    expect(motionAvailable()).toBe(false);
    expect(readDurationMs('--dur-tell')).toBeNull();
    expect(readEasing('--ease-entrance')).toBeNull();
  });

  it('reports motion once the scale is declared', () => {
    root.setProperty('--dur-tell', '500ms');
    expect(motionAvailable()).toBe(true);
  });

  it('reports no motion under a [data-motion="off"] ancestor', () => {
    root.setProperty('--dur-tell', '500ms');
    document.body.innerHTML = '<div data-motion="off"></div>';
    expect(motionAvailable()).toBe(false);
  });

  it('parses milliseconds and seconds', () => {
    root.setProperty('--stagger-word', '40ms');
    expect(readDurationMs('--stagger-word')).toBe(40);
    root.setProperty('--stagger-word', '0.5s');
    expect(readDurationMs('--stagger-word')).toBe(500);
  });

  it('refuses a value that is not a length rather than guessing one', () => {
    root.setProperty('--stagger-word', 'calc(2 * 20ms)');
    expect(readDurationMs('--stagger-word')).toBeNull();
  });

  it('hands an easing back verbatim for the Web Animations API', () => {
    root.setProperty('--ease-entrance', 'cubic-bezier(0, 0, 0, 1)');
    expect(readEasing('--ease-entrance')).toBe('cubic-bezier(0, 0, 0, 1)');
  });
});
