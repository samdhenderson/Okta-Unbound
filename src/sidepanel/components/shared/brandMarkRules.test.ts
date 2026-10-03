import { describe, expect, it } from 'vitest';
import { type MarkRole, type MarkState, resolveMark, stillFormation } from './brandMarkRules';
import { N } from './unboundGeometry';

describe('resolveMark', () => {
  const cases: [
    MarkRole,
    MarkState | undefined,
    number | null,
    string,
    string | null,
    number | null,
    boolean,
  ][] = [
    // role, state, value → formation, tone, lit, flash
    ['seal', 'connected', null, 'u', null, null, false],
    ['seal', 'detecting', null, 'ripple', null, null, false],
    ['seal', 'offline', null, 'dot', 'muted', null, false],
    ['action', 'idle', null, 'u', null, null, false],
    ['action', 'syncing', null, 'roll', null, null, false],
    ['action', 'throttled', null, 'roll', 'warning', null, false],
    ['action', 'synced', null, 'u', 'success', null, true],
    ['action', 'failed', null, 'u', 'danger', null, false],
    ['progress', 'loading', 0.5, 'logo', null, 9, false],
    ['progress', 'loading', null, 'roll', null, null, false],
    ['progress', 'done', null, 'u', null, null, false],
    ['progress', 'failed', null, 'u', 'danger', null, false],
    ['activity', 'idle', null, 'u', null, null, false],
    ['activity', 'processing', 0.25, 'logo', null, 4, false],
    ['activity', 'processing', null, 'roll', null, null, false],
    ['activity', 'throttled', null, 'roll', 'warning', null, false],
    ['activity', 'cooldown', null, 'ripple', 'warning', null, false],
    ['activity', 'cancelling', null, 'u', 'muted', null, false],
    ['empty', 'waiting', null, 'ripple', null, null, false],
    ['empty', 'still', null, 'u', null, null, false],
    ['seal', undefined, null, 'u', null, null, false],
  ];

  it.each(cases)('%s / %s (value %s) → %s', (role, state, value, formation, tone, lit, flash) => {
    const r = resolveMark(role, state, value);
    expect(r.formation).toBe(formation);
    expect(r.tone).toBe(tone);
    expect(r.lit).toBe(lit);
    expect(r.flash).toBe(flash);
  });

  it('spins the throttled wheel at 30°/s and the busy wheel at 120°/s', () => {
    expect(resolveMark('action', 'throttled').params.speed).toBe(30);
    expect(resolveMark('action', 'syncing').params.speed).toBe(120);
  });

  it('clamps determinate progress to the 18 keys', () => {
    expect(resolveMark('progress', 'loading', 1).lit).toBe(N);
    expect(resolveMark('progress', 'loading', 1.7).lit).toBe(N);
    expect(resolveMark('progress', 'loading', -0.2).lit).toBe(0);
  });

  it('rests on the still ring for the ring variant, and keeps every moving row', () => {
    expect(resolveMark('seal', 'connected', null, 'logo').formation).toBe('logo');
    expect(resolveMark('action', 'failed', null, 'logo')).toMatchObject({
      formation: 'logo',
      tone: 'danger',
    });
    expect(resolveMark('action', 'syncing', null, 'logo').formation).toBe('roll');
    expect(resolveMark('seal', 'offline', null, 'logo').formation).toBe('dot');
  });
});

describe('stillFormation', () => {
  it('keeps the U, the still ring and the dot, and stills every moving ring', () => {
    expect(stillFormation('u')).toBe('u');
    expect(stillFormation('dot')).toBe('dot');
    expect(stillFormation('logo')).toBe('logo');
    (['roll', 'ripple', 'bloom', 'shed'] as const).forEach((f) =>
      expect(stillFormation(f)).toBe('logo'),
    );
  });
});
