/**
 * Tests for `readingScene` and `pageAtEnd`, the decision behind the lit link in
 * the chapter bar. The observer and listener around them need a real layout.
 */
import { describe, it, expect } from 'vitest';
import { pageAtEnd, readingScene } from './sceneRegistry';

const LINE = 315;

describe('readingScene', () => {
  it('reads nothing above the first scene', () => {
    expect(
      readingScene(
        [
          { id: 'a', top: 600 },
          { id: 'b', top: 1800 },
        ],
        LINE,
        false,
      ),
    ).toBeNull();
  });

  it('reads the scene across the reading line', () => {
    expect(
      readingScene(
        [
          { id: 'a', top: -900 },
          { id: 'b', top: 300 },
          { id: 'c', top: 1500 },
        ],
        LINE,
        false,
      ),
    ).toBe('b');
  });

  it('reads the last scene at the end of the page when it is too short to reach the line', () => {
    const scenes = [
      { id: 'a', top: -1400 },
      { id: 'b', top: -200 },
      { id: 'c', top: 640 },
    ];
    expect(readingScene(scenes, LINE, false)).toBe('b');
    expect(readingScene(scenes, LINE, true)).toBe('c');
  });

  it('reads nothing on a page with no scenes, at its end or not', () => {
    expect(readingScene([], LINE, true)).toBeNull();
  });
});

describe('pageAtEnd', () => {
  it('is false until the viewport reaches the bottom of the page', () => {
    expect(pageAtEnd(0, 900, 4000)).toBe(false);
    expect(pageAtEnd(3000, 900, 4000)).toBe(false);
  });

  it('is true at the bottom, within a fractional pixel of it', () => {
    expect(pageAtEnd(3100, 900, 4000)).toBe(true);
    expect(pageAtEnd(3099.4, 900, 4000)).toBe(true);
  });

  it('is false on a page that does not scroll', () => {
    expect(pageAtEnd(0, 900, 900)).toBe(false);
    expect(pageAtEnd(0, 900, 600)).toBe(false);
  });
});
