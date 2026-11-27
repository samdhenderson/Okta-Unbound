/**
 * The Okta context's priority table: one case per status row, the ring each state
 * moves in, and the collisions that prove the order. Every state is a word — the
 * tone and the ring add to it, never replace it.
 */
import { describe, it, expect } from 'vitest';
import { resolveOktaContext, type OktaContextInput } from './resolveOktaContext';
import { ROLL_SPEED_THROTTLED } from '../shared/keyGeometry';

const REST: OktaContextInput = {
  session: 'live',
  traffic: 'idle',
  syncing: false,
  syncFailed: false,
  introRunning: false,
  pointingAtOkta: false,
};

const okta = (over: Partial<OktaContextInput>) => resolveOktaContext({ ...REST, ...over });

describe('resolveOktaContext — one case per row', () => {
  it('1. signed out after a 401: danger, the still ring', () => {
    expect(okta({ session: 'signed-out' })).toMatchObject({
      status: 'signed-out',
      tone: 'danger',
      formation: 'logo',
    });
  });

  it('2. an Okta tab that does not answer: danger, the dot', () => {
    expect(okta({ session: 'unreachable' })).toMatchObject({
      status: 'unreachable',
      tone: 'danger',
      formation: 'dot',
    });
  });

  it('3. no Okta tab: neutral, the dot', () => {
    expect(okta({ session: 'no-tab' })).toMatchObject({
      status: 'no-tab',
      tone: 'neutral',
      formation: 'dot',
    });
  });

  it('4. connecting: neutral, the ring ripples', () => {
    expect(okta({ session: 'connecting' })).toMatchObject({
      status: 'connecting',
      tone: 'neutral',
      formation: 'ripple',
    });
  });

  it('5. Okta cooldown: "Rate limited", the ring ripples in amber', () => {
    expect(okta({ traffic: 'cooldown' })).toMatchObject({
      status: 'rate-limited',
      tone: 'warning',
      formation: 'ripple',
    });
  });

  it('6. Okta throttled: "Throttled", a slow ring roll in amber', () => {
    expect(okta({ traffic: 'throttled' })).toMatchObject({
      status: 'throttled',
      tone: 'warning',
      formation: 'roll',
      rollSpeed: ROLL_SPEED_THROTTLED,
    });
  });

  it('7. sync failed: "Sync failed" in danger, the still ring', () => {
    expect(okta({ syncFailed: true })).toMatchObject({
      status: 'sync-failed',
      tone: 'danger',
      formation: 'logo',
    });
  });

  it('8. live and quiet: the still ring, not raised', () => {
    expect(okta({})).toEqual({
      status: 'live',
      tone: 'live',
      formation: 'logo',
      rollSpeed: undefined,
      raised: false,
    });
  });
});

describe('resolveOktaContext — the ring', () => {
  it('rolls at the engine’s default speed while requests to Okta are in flight', () => {
    expect(okta({ traffic: 'busy' })).toMatchObject({
      status: 'live',
      formation: 'roll',
      rollSpeed: undefined,
    });
  });

  it('rolls at the engine’s default speed while a snapshot syncs', () => {
    expect(okta({ syncing: true })).toMatchObject({
      status: 'live',
      formation: 'roll',
      rollSpeed: undefined,
    });
  });

  it('waits for the intro: the first-run show is not interrupted, and the word still says it', () => {
    expect(okta({ traffic: 'busy', introRunning: true }).formation).toBe('logo');
    expect(okta({ traffic: 'cooldown', introRunning: true })).toMatchObject({
      status: 'rate-limited',
      formation: 'logo',
    });
  });

  it('is raised while an Okta action is pointed at, and keeps moving', () => {
    expect(okta({ pointingAtOkta: true })).toMatchObject({ formation: 'logo', raised: true });
    expect(okta({ pointingAtOkta: true, traffic: 'busy' })).toMatchObject({
      formation: 'roll',
      raised: true,
    });
  });

  it('keeps the danger tone of a failed sync while pointed at', () => {
    expect(okta({ pointingAtOkta: true, syncFailed: true })).toMatchObject({
      status: 'sync-failed',
      tone: 'danger',
      raised: true,
    });
  });
});

describe('resolveOktaContext — priority', () => {
  const everything: Partial<OktaContextInput> = {
    traffic: 'cooldown',
    syncing: true,
    syncFailed: true,
    pointingAtOkta: true,
  };

  it('no Okta tab outranks everything', () => {
    expect(okta({ ...everything, session: 'no-tab' })).toMatchObject({
      status: 'no-tab',
      formation: 'dot',
    });
  });

  it('a 401 outranks Okta pushing back and a failed sync', () => {
    expect(okta({ ...everything, session: 'signed-out' }).status).toBe('signed-out');
  });

  it('connecting outranks traffic and a failed sync', () => {
    expect(okta({ ...everything, session: 'connecting' })).toMatchObject({
      status: 'connecting',
      formation: 'ripple',
    });
  });

  it('Okta pushing back outranks a failed sync and ordinary traffic', () => {
    expect(okta(everything)).toMatchObject({ status: 'rate-limited', formation: 'ripple' });
    expect(okta({ ...everything, traffic: 'throttled' })).toMatchObject({
      status: 'throttled',
      formation: 'roll',
      rollSpeed: ROLL_SPEED_THROTTLED,
    });
  });

  it('a failed sync still rolls while a new sync runs', () => {
    expect(okta({ syncFailed: true, syncing: true })).toMatchObject({
      status: 'sync-failed',
      formation: 'roll',
    });
  });
});
