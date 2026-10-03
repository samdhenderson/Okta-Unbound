/**
 * @module sidepanel/components/panelTop/usePanelTopMark
 * @description The panel-top mark's state, as a pure priority table.
 *
 * The mark reports the panel's relationship with Okta and nothing else. It
 * rests as the U; it is the ring whenever it is in motion, and while the reader
 * points at an action that opens an Okta tab. Its formation, colour, lit-key
 * count and scale are resolved top-down — the first row whose condition holds
 * wins:
 *
 * | #  | Condition                                    | Formation          | Colour                     |
 * |----|----------------------------------------------|--------------------|----------------------------|
 * | 1  | No Okta tab                                  | `dot`              | `neutral-400`              |
 * | 2  | Detecting the Okta tab                       | ring `ripple`      | `neutral-900`              |
 * | 3  | Navigating / syncing / intro absorb          | ring `roll`        | `neutral-900` / `primary` in the intro |
 * | 4  | Intro spread & gather                        | ring `bloom`       | `primary`                  |
 * | 5  | Intro pre                                    | ring `logo`        | `primary`                  |
 * | 6  | Pointing at an Okta action (unless the offer is counting down with the menu shut) | ring `logo` | the menu's `primary`, else `danger` after a failed sync, else `neutral-900` |
 * | 7  | Menu open                                    | `u`, raised        | `primary`                  |
 * | 8  | Offer folded down                            | ring `logo`, lit 18→0 | `primary`               |
 * | 9  | Intro reveal                                 | `u` (the wave)     | `primary`                  |
 * | 10 | Sync failed                                  | `u`                | `danger`                   |
 * | 11 | Rest                                         | `u`                | `neutral-900`              |
 *
 * Moves between `u` and any ring formation run the engine's scripted U↔ring
 * tween; the intro therefore ends on the ring→U wave at `reveal`.
 */
import { useMemo } from 'react';
import { ROLL_SPEED_THROTTLED } from '../shared/keyGeometry';

/** The mark's formations this surface uses — a subset of the key-mark engine's. */
export type PanelTopMarkFormation = 'u' | 'logo' | 'bloom' | 'roll' | 'ripple' | 'dot';
/** The colour token the mark is drawn in; resolve with `var(--color-<token>)`. */
export type PanelTopMarkColor = 'neutral-400' | 'neutral-900' | 'primary' | 'danger' | 'warning';
/**
 * Okta traffic, as the scheduler reports it: requests in flight or queued
 * (`busy`), held back by a near-empty rate bucket (`throttled`), or waiting out
 * a 429 (`cooldown`).
 */
export type PanelTopOktaTraffic = 'idle' | 'busy' | 'throttled' | 'cooldown';
/** Whether the panel can see an Okta tab, and whether it has finished looking. */
export type PanelTopOktaTab = 'none' | 'detecting' | 'connected';
/** The first-run intro's phase; `done` once it has played (or never will). */
export type PanelTopIntroPhase = 'pre' | 'spread' | 'gather' | 'absorb' | 'reveal' | 'done';

/** The number of keys in the mark; the offer's countdown dims them one by one. */
export const MARK_KEY_COUNT = 18;
/** `roll`'s speed while navigating or absorbing the intro. Syncing uses the engine default. */
export const NAVIGATION_ROLL_SPEED = 300;
/** The mark's scale while the menu is open or the intro is absorbing. */
export const RAISED_SCALE = 1.06;

/** Everything the mark's state is resolved from. */
export interface PanelTopMarkInput {
  /** The live Okta tab. */
  oktaTab: PanelTopOktaTab;
  /** The panel is crossfading to another address. */
  navigating: boolean;
  /** A snapshot sync or refresh is in flight. */
  syncing: boolean;
  /** The last sync failed. */
  syncFailed: boolean;
  /** Requests to Okta: any traffic turns the U into the ring. */
  traffic: PanelTopOktaTraffic;
  /** The launchpad menu is open. */
  menuOpen: boolean;
  /** The handoff fold is down. */
  offerOpen: boolean;
  /** Share of the offer's countdown left, `1 → 0`. Read only while {@link PanelTopMarkInput.offerOpen}. */
  offerRemaining: number;
  /** The first-run intro's phase. */
  introPhase: PanelTopIntroPhase;
  /** An action that opens an Okta tab is hovered or focused. */
  pointingAtOkta: boolean;
}

/** The resolved mark, in the key-mark engine's vocabulary. */
export interface PanelTopMarkState {
  /** Which formation the keys take. */
  formation: PanelTopMarkFormation;
  /** The colour token. */
  color: PanelTopMarkColor;
  /** How many of the {@link MARK_KEY_COUNT} keys are filled. */
  lit: number;
  /** Scale on the mark's box. */
  scale: number;
  /** `roll` speed, when it differs from the engine default; `undefined` otherwise. */
  rollSpeed: number | undefined;
}

/** A row's result before the shared defaults are applied. */
type Row = Pick<PanelTopMarkState, 'formation' | 'color'> & Partial<PanelTopMarkState>;

function resolveRow(input: PanelTopMarkInput): Row {
  const { oktaTab, introPhase, menuOpen, offerOpen } = input;
  const introRunning = introPhase !== 'done';

  if (oktaTab === 'none') return { formation: 'dot', color: 'neutral-400' };
  if (oktaTab === 'detecting') return { formation: 'ripple', color: 'neutral-900' };

  // Okta pushing back outranks ordinary work: amber, per the key mark's colour rules.
  if (!introRunning && input.traffic === 'cooldown') {
    return { formation: 'ripple', color: 'warning' };
  }
  if (!introRunning && input.traffic === 'throttled') {
    return { formation: 'roll', color: 'warning', rollSpeed: ROLL_SPEED_THROTTLED };
  }

  if (
    input.navigating ||
    input.syncing ||
    (!introRunning && input.traffic === 'busy') ||
    introPhase === 'absorb'
  ) {
    const fast = input.navigating || introPhase === 'absorb';
    return {
      formation: 'roll',
      color: introRunning ? 'primary' : 'neutral-900',
      rollSpeed: fast ? NAVIGATION_ROLL_SPEED : undefined,
      scale: introPhase === 'absorb' ? RAISED_SCALE : undefined,
    };
  }

  if (introPhase === 'spread' || introPhase === 'gather') {
    return { formation: 'bloom', color: 'primary' };
  }
  if (introPhase === 'pre') return { formation: 'logo', color: 'primary' };

  // A counting-down offer is already the ring; pointing must not wipe its countdown.
  if (input.pointingAtOkta && (menuOpen || !offerOpen)) {
    return {
      formation: 'logo',
      color: menuOpen ? 'primary' : input.syncFailed ? 'danger' : 'neutral-900',
      scale: menuOpen ? RAISED_SCALE : undefined,
    };
  }

  if (menuOpen) return { formation: 'u', color: 'primary', scale: RAISED_SCALE };

  if (offerOpen) {
    const fraction = Math.min(1, Math.max(0, input.offerRemaining));
    return { formation: 'logo', color: 'primary', lit: Math.ceil(fraction * MARK_KEY_COUNT) };
  }

  if (introRunning) return { formation: 'u', color: 'primary' };
  if (input.syncFailed) return { formation: 'u', color: 'danger' };
  return { formation: 'u', color: 'neutral-900' };
}

/**
 * Resolve the mark's state from the panel's — pure, so every row is testable
 * without rendering.
 */
export function resolvePanelTopMark(input: PanelTopMarkInput): PanelTopMarkState {
  const row = resolveRow(input);
  return {
    formation: row.formation,
    color: row.color,
    lit: row.lit ?? MARK_KEY_COUNT,
    scale: row.scale ?? 1,
    rollSpeed: row.rollSpeed,
  };
}

/** {@link resolvePanelTopMark}, memoised on its inputs. */
export function usePanelTopMark(input: PanelTopMarkInput): PanelTopMarkState {
  const {
    oktaTab,
    navigating,
    syncing,
    syncFailed,
    traffic,
    menuOpen,
    offerOpen,
    offerRemaining,
    introPhase,
    pointingAtOkta,
  } = input;
  return useMemo(
    () =>
      resolvePanelTopMark({
        oktaTab,
        navigating,
        syncing,
        syncFailed,
        traffic,
        menuOpen,
        offerOpen,
        offerRemaining,
        introPhase,
        pointingAtOkta,
      }),
    [
      oktaTab,
      navigating,
      syncing,
      syncFailed,
      traffic,
      menuOpen,
      offerOpen,
      offerRemaining,
      introPhase,
      pointingAtOkta,
    ],
  );
}
