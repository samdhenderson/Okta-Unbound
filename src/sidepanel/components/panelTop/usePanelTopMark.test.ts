/**
 * The Menu button glyph's priority table, one case per row, plus the collisions
 * that prove the order. The rows that reported the Okta tab moved to
 * `resolveOktaContext.test.ts` with the state itself.
 */
import { describe, it, expect } from 'vitest';
import {
  resolvePanelTopMark,
  NAVIGATION_ROLL_SPEED,
  RAISED_SCALE,
  type PanelTopMarkInput,
} from './usePanelTopMark';

const REST: PanelTopMarkInput = { menuOpen: false, introPhase: 'done' };

const mark = (over: Partial<PanelTopMarkInput>) => resolvePanelTopMark({ ...REST, ...over });

describe('resolvePanelTopMark — one case per row', () => {
  it('1. intro absorb: a fast, raised ring roll in primary', () => {
    expect(mark({ introPhase: 'absorb' })).toEqual({
      formation: 'roll',
      color: 'primary',
      rollSpeed: NAVIGATION_ROLL_SPEED,
      scale: RAISED_SCALE,
    });
  });

  it.each(['spread', 'gather'] as const)(
    '2. intro %s: ring bloom in primary at rest scale',
    (p) => {
      expect(mark({ introPhase: p })).toMatchObject({
        formation: 'bloom',
        color: 'primary',
        scale: 1,
      });
    },
  );

  it('3. intro pre: the still ring in primary', () => {
    expect(mark({ introPhase: 'pre' })).toMatchObject({ formation: 'logo', color: 'primary' });
  });

  it('4. menu open: the raised U in primary — the U, not bloom', () => {
    expect(mark({ menuOpen: true })).toMatchObject({
      formation: 'u',
      color: 'primary',
      scale: RAISED_SCALE,
    });
  });

  it('5. intro reveal: the U in primary (the ring → U wave)', () => {
    expect(mark({ introPhase: 'reveal' })).toMatchObject({ formation: 'u', color: 'primary' });
  });

  it('6. rest: the U in neutral-900, unscaled', () => {
    expect(mark({})).toEqual({
      formation: 'u',
      color: 'neutral-900',
      scale: 1,
      rollSpeed: undefined,
    });
  });
});

describe('resolvePanelTopMark — priority', () => {
  it('the intro outranks the open menu', () => {
    expect(mark({ introPhase: 'gather', menuOpen: true }).formation).toBe('bloom');
    expect(mark({ introPhase: 'pre', menuOpen: true }).formation).toBe('logo');
  });

  it('the open menu outranks the intro’s reveal', () => {
    expect(mark({ introPhase: 'reveal', menuOpen: true })).toMatchObject({
      formation: 'u',
      scale: RAISED_SCALE,
    });
  });
});
