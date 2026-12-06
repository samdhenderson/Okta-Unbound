/**
 * @module sidepanel/components/shared/brandMarkRules
 * @description The role × state rule table that picks `BrandMark`'s formation, colour and
 * fill. Pure: no React, no DOM.
 *
 * @remarks
 * - The mark rests as the U. Anything in motion (syncing, loading, processing, detecting,
 *   throttled) is the ring, rolling or rippling. No Okta tab is the dot, pulled in from the
 *   ring. Determinate progress is the ring with lit keys.
 * - A mark whose rest shape is the ring (the still icon on an action that opens an Okta tab)
 *   rests on the static ring instead.
 *
 * @see docs/components.md
 */
import type { StatusType } from './status';
import {
  type Formation,
  type FormationParams,
  ROLL_SPEED,
  ROLL_SPEED_THROTTLED,
} from './keyGeometry';
import { N } from './unboundGeometry';

/** What a mark reports. Each role has its own state list. */
export type MarkRole = 'seal' | 'action' | 'progress' | 'activity' | 'empty';

/** Every role's states. */
export interface MarkStates {
  seal: 'connected' | 'detecting' | 'offline';
  action: 'idle' | 'syncing' | 'throttled' | 'synced' | 'failed';
  progress: 'loading' | 'done' | 'failed';
  activity: 'idle' | 'processing' | 'throttled' | 'cooldown' | 'cancelling';
  empty: 'waiting' | 'still';
}

/** Any state of any role. */
export type MarkState = MarkStates[MarkRole];

/**
 * A rule-driven colour. `null` in a resolution means "the rest colour, brand on
 * hover when clickable". `muted` is the grey of the dot and of cancelling.
 */
export type MarkTone = Exclude<StatusType, 'info'> | 'muted';

/** The formation a mark rests on: the U, or (for the ring variant) the still ring. */
export type RestFormation = Extract<Formation, 'u' | 'logo'>;

/** What the rules decide for a role and state. */
export interface MarkResolution {
  formation: Formation;
  params: FormationParams;
  /** The status colour, or `null` for the rest colour. */
  tone: MarkTone | null;
  /** True when the tone is a transient flash (synced: green for 1.5s, then the rest colour). */
  flash: boolean;
  /** Determinate progress: how many keys, clockwise from the top, are lit. `null` = all. */
  lit: number | null;
}

const plain = (formation: Formation, tone: MarkTone | null = null): MarkResolution => ({
  formation,
  params: {},
  tone,
  flash: false,
  lit: null,
});

const wheel = (speed: number = ROLL_SPEED, tone: MarkTone | null = null): MarkResolution => ({
  formation: 'roll',
  params: { speed },
  tone,
  flash: false,
  lit: null,
});

/** Lit-key count for a determinate value; `null` when there is no value. */
export function litCount(value: number | null | undefined): number | null {
  if (value == null || Number.isNaN(value)) return null;
  return Math.floor(Math.min(1, Math.max(0, value)) * N);
}

/** Determinate fill (on the ring) when a value is present, else the indeterminate wheel. */
const progressOrWheel = (value: number | null | undefined): MarkResolution => {
  const lit = litCount(value);
  return lit == null ? wheel() : { ...plain('logo'), lit };
};

/**
 * The role × state rule table. Unknown or absent states rest on `rest`.
 *
 * @param role - What the mark reports.
 * @param state - The role's current state.
 * @param value - Determinate progress, 0–1, for `progress`/`activity`.
 * @param rest - The rest formation: `u` (the brand) or `logo` (the ring variant).
 */
export function resolveMark(
  role: MarkRole,
  state: MarkState | undefined,
  value?: number | null,
  rest: RestFormation = 'u',
): MarkResolution {
  switch (role) {
    case 'seal':
      if (state === 'detecting') return plain('ripple');
      if (state === 'offline') return plain('dot', 'muted');
      return plain(rest);
    case 'action':
      if (state === 'syncing') return wheel();
      if (state === 'throttled') return wheel(ROLL_SPEED_THROTTLED, 'warning');
      if (state === 'synced') return { ...plain(rest, 'success'), flash: true };
      if (state === 'failed') return plain(rest, 'danger');
      return plain(rest);
    case 'progress':
      if (state === 'loading') return progressOrWheel(value);
      if (state === 'failed') return plain(rest, 'danger');
      return plain(rest);
    case 'activity':
      if (state === 'processing') return progressOrWheel(value);
      if (state === 'throttled') return wheel(ROLL_SPEED_THROTTLED, 'warning');
      if (state === 'cooldown') return plain('ripple', 'warning');
      if (state === 'cancelling') return plain(rest, 'muted');
      return plain(rest);
    case 'empty':
      return state === 'waiting' ? plain('ripple') : plain(rest);
  }
}

/**
 * The formation a mark shows with motion withheld: the still form of the same
 * shape. Moving ring formations become the still ring; the U, the still ring
 * and the dot are already still.
 */
export function stillFormation(form: Formation): Formation {
  return form === 'u' || form === 'dot' ? form : 'logo';
}
