/**
 * The mark's priority table, one case per row, plus the collisions that prove
 * the order: a higher row must win over every lower one that also holds.
 */
import { describe, it, expect } from 'vitest';
import {
  resolvePanelTopMark,
  MARK_KEY_COUNT,
  NAVIGATION_ROLL_SPEED,
  RAISED_SCALE,
  type PanelTopMarkInput,
} from './usePanelTopMark';
import { ROLL_SPEED_THROTTLED } from '../shared/keyGeometry';

const REST: PanelTopMarkInput = {
  oktaTab: 'connected',
  navigating: false,
  syncing: false,
  syncFailed: false,
  traffic: 'idle',
  menuOpen: false,
  offerOpen: false,
  offerRemaining: 1,
  introPhase: 'done',
  pointingAtOkta: false,
};

const mark = (over: Partial<PanelTopMarkInput>) => resolvePanelTopMark({ ...REST, ...over });

describe('resolvePanelTopMark — one case per row', () => {
  it('1. no Okta tab: dot, neutral-400', () => {
    expect(mark({ oktaTab: 'none' })).toMatchObject({ formation: 'dot', color: 'neutral-400' });
  });

  it('2. detecting: ring ripple, neutral-900', () => {
    expect(mark({ oktaTab: 'detecting' })).toMatchObject({
      formation: 'ripple',
      color: 'neutral-900',
    });
  });

  it('3a. navigating: a fast ring roll in neutral-900', () => {
    expect(mark({ navigating: true })).toEqual({
      formation: 'roll',
      color: 'neutral-900',
      lit: MARK_KEY_COUNT,
      scale: 1,
      rollSpeed: NAVIGATION_ROLL_SPEED,
    });
  });

  it('3b. syncing: a ring roll at the engine’s default speed', () => {
    expect(mark({ syncing: true })).toMatchObject({
      formation: 'roll',
      color: 'neutral-900',
      rollSpeed: undefined,
    });
  });

  it('2a. Okta cooldown: the ring ripples in amber', () => {
    expect(mark({ traffic: 'cooldown' })).toMatchObject({ formation: 'ripple', color: 'warning' });
  });

  it('2b. Okta throttled: a slow ring roll in amber', () => {
    expect(mark({ traffic: 'throttled' })).toMatchObject({
      formation: 'roll',
      color: 'warning',
      rollSpeed: ROLL_SPEED_THROTTLED,
    });
  });

  it('3d. requests to Okta in flight: a ring roll at the engine’s default speed', () => {
    expect(mark({ traffic: 'busy' })).toMatchObject({
      formation: 'roll',
      color: 'neutral-900',
      rollSpeed: undefined,
    });
  });

  it('traffic waits for the intro: the first-run show is not interrupted', () => {
    expect(mark({ traffic: 'busy', introPhase: 'spread' })).toMatchObject({ formation: 'bloom' });
    expect(mark({ traffic: 'cooldown', introPhase: 'pre' })).toMatchObject({ formation: 'logo' });
  });

  it('Okta pushing back outranks navigating', () => {
    expect(mark({ traffic: 'throttled', navigating: true })).toMatchObject({ color: 'warning' });
  });

  it('3c. intro absorb: a fast, raised ring roll in primary', () => {
    expect(mark({ introPhase: 'absorb' })).toMatchObject({
      formation: 'roll',
      color: 'primary',
      rollSpeed: NAVIGATION_ROLL_SPEED,
      scale: RAISED_SCALE,
    });
  });

  it.each(['spread', 'gather'] as const)(
    '4. intro %s: ring bloom in primary at rest scale',
    (p) => {
      expect(mark({ introPhase: p })).toMatchObject({
        formation: 'bloom',
        color: 'primary',
        scale: 1,
      });
    },
  );

  it('5. intro pre: the still ring in primary', () => {
    expect(mark({ introPhase: 'pre' })).toMatchObject({ formation: 'logo', color: 'primary' });
  });

  it('6a. pointing at an Okta action: the still ring in neutral-900', () => {
    expect(mark({ pointingAtOkta: true })).toEqual({
      formation: 'logo',
      color: 'neutral-900',
      lit: MARK_KEY_COUNT,
      scale: 1,
      rollSpeed: undefined,
    });
  });

  it('6b. pointing from inside the open menu: the raised ring in primary', () => {
    expect(mark({ pointingAtOkta: true, menuOpen: true })).toMatchObject({
      formation: 'logo',
      color: 'primary',
      scale: RAISED_SCALE,
    });
  });

  it('6c. pointing after a failed sync keeps the danger colour', () => {
    expect(mark({ pointingAtOkta: true, syncFailed: true })).toMatchObject({
      formation: 'logo',
      color: 'danger',
    });
  });

  it('7. menu open: the raised U in primary — the U, not bloom', () => {
    expect(mark({ menuOpen: true })).toMatchObject({
      formation: 'u',
      color: 'primary',
      scale: RAISED_SCALE,
    });
  });

  it('8. offer folded: the ring in primary, lit counting down with the time left', () => {
    expect(mark({ offerOpen: true, offerRemaining: 1 })).toMatchObject({
      formation: 'logo',
      color: 'primary',
      lit: MARK_KEY_COUNT,
    });
    expect(mark({ offerOpen: true, offerRemaining: 0.5 }).lit).toBe(9);
    expect(mark({ offerOpen: true, offerRemaining: 0.01 }).lit).toBe(1);
    expect(mark({ offerOpen: true, offerRemaining: 0 }).lit).toBe(0);
  });

  it('9. intro reveal: the U in primary (the ring → U wave)', () => {
    expect(mark({ introPhase: 'reveal' })).toMatchObject({ formation: 'u', color: 'primary' });
  });

  it('10. sync failed: the U in danger', () => {
    expect(mark({ syncFailed: true })).toMatchObject({ formation: 'u', color: 'danger' });
  });

  it('11. rest: the U in neutral-900, every key lit, unscaled', () => {
    expect(mark({})).toEqual({
      formation: 'u',
      color: 'neutral-900',
      lit: MARK_KEY_COUNT,
      scale: 1,
      rollSpeed: undefined,
    });
  });
});

describe('resolvePanelTopMark — priority', () => {
  const everything: Partial<PanelTopMarkInput> = {
    navigating: true,
    syncing: true,
    syncFailed: true,
    menuOpen: true,
    offerOpen: true,
    offerRemaining: 0.5,
    pointingAtOkta: true,
  };

  it('no Okta tab outranks everything', () => {
    expect(mark({ ...everything, oktaTab: 'none' }).formation).toBe('dot');
  });

  it('detecting outranks navigation, pointing and the menu', () => {
    expect(mark({ ...everything, oktaTab: 'detecting' }).formation).toBe('ripple');
  });

  it('navigation outranks pointing, the menu, the offer and a failed sync', () => {
    expect(mark(everything)).toMatchObject({ formation: 'roll', color: 'neutral-900' });
  });

  it('the intro outranks pointing', () => {
    expect(mark({ introPhase: 'gather', pointingAtOkta: true }).formation).toBe('bloom');
  });

  it('pointing outranks the menu, which keeps its colour', () => {
    expect(mark({ ...everything, navigating: false, syncing: false })).toMatchObject({
      formation: 'logo',
      color: 'primary',
      lit: MARK_KEY_COUNT,
    });
  });

  it('pointing with the menu shut leaves the offer’s countdown standing', () => {
    expect(mark({ offerOpen: true, offerRemaining: 0.5, pointingAtOkta: true })).toMatchObject({
      formation: 'logo',
      color: 'primary',
      lit: 9,
    });
  });

  it('the menu outranks the offer and a failed sync', () => {
    expect(
      mark({ ...everything, navigating: false, syncing: false, pointingAtOkta: false }),
    ).toMatchObject({ formation: 'u', color: 'primary', lit: MARK_KEY_COUNT });
  });

  it('the offer outranks a failed sync', () => {
    expect(mark({ offerOpen: true, offerRemaining: 0.5, syncFailed: true })).toMatchObject({
      color: 'primary',
      lit: 9,
    });
  });

  it('clamps an out-of-range remaining share', () => {
    expect(mark({ offerOpen: true, offerRemaining: 2 }).lit).toBe(MARK_KEY_COUNT);
    expect(mark({ offerOpen: true, offerRemaining: -1 }).lit).toBe(0);
  });
});
