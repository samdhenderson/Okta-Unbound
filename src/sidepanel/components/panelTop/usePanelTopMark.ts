/**
 * @module sidepanel/components/panelTop/usePanelTopMark
 * @description The Menu button's glyph, as a pure priority table.
 *
 * @remarks
 * - The glyph is the Unbound mark on the button that opens the launchpad. It says nothing
 *   about the Okta tab: the Okta context in the chrome bar states that in words
 *   (`resolveOktaContext`).
 * - It has three jobs: rest, show the menu is open, and play the first-run intro. The table
 *   is on {@link resolvePanelTopMark}.
 * - Moves between `u` and any ring formation run the engine's scripted U↔ring tween, so the
 *   intro ends on the ring→U wave at `reveal`.
 *
 * @see docs/page-shell.md
 */
import { useMemo } from 'react';

/** The glyph's formations, a subset of the key-mark engine's. */
export type PanelTopMarkFormation = 'u' | 'logo' | 'bloom' | 'roll';
/** The colour token the glyph is drawn in; resolve with `var(--color-<token>)`. */
export type PanelTopMarkColor = 'neutral-900' | 'primary';
/** The first-run intro's phase; `done` once it has played (or never will). */
export type PanelTopIntroPhase = 'pre' | 'spread' | 'gather' | 'absorb' | 'reveal' | 'done';

/** `roll`'s speed while the intro absorbs into the glyph. */
export const NAVIGATION_ROLL_SPEED = 300;
/** The glyph's scale while the menu is open or the intro is absorbing. */
export const RAISED_SCALE = 1.06;

/** Everything the glyph's state is resolved from. */
export interface PanelTopMarkInput {
  /** The launchpad menu is open. */
  menuOpen: boolean;
  /** The first-run intro's phase. */
  introPhase: PanelTopIntroPhase;
}

/** The resolved glyph, in the key-mark engine's vocabulary. */
export interface PanelTopMarkState {
  /** Which formation the keys take. */
  formation: PanelTopMarkFormation;
  /** The colour token. */
  color: PanelTopMarkColor;
  /** Scale on the glyph's box. */
  scale: number;
  /** `roll` speed, when it differs from the engine default; `undefined` otherwise. */
  rollSpeed: number | undefined;
}

/**
 * Resolve the glyph's state from the menu and the intro. Resolved top-down, first row wins:
 *
 * | # | Condition              | Formation                 | Colour        |
 * |---|------------------------|---------------------------|---------------|
 * | 1 | Intro absorb           | ring `roll`, fast, raised | `primary`     |
 * | 2 | Intro spread & gather  | ring `bloom`              | `primary`     |
 * | 3 | Intro pre              | ring `logo`               | `primary`     |
 * | 4 | Menu open              | `u`, raised               | `primary`     |
 * | 5 | Intro reveal           | `u` (the wave)            | `primary`     |
 * | 6 | Rest                   | `u`                       | `neutral-900` |
 *
 * @remarks
 * Pure, so every row is testable without rendering.
 */
export function resolvePanelTopMark({
  menuOpen,
  introPhase,
}: PanelTopMarkInput): PanelTopMarkState {
  const still = { scale: 1, rollSpeed: undefined };
  if (introPhase === 'absorb') {
    return {
      formation: 'roll',
      color: 'primary',
      scale: RAISED_SCALE,
      rollSpeed: NAVIGATION_ROLL_SPEED,
    };
  }
  if (introPhase === 'spread' || introPhase === 'gather') {
    return { formation: 'bloom', color: 'primary', ...still };
  }
  if (introPhase === 'pre') return { formation: 'logo', color: 'primary', ...still };
  if (menuOpen)
    return { formation: 'u', color: 'primary', scale: RAISED_SCALE, rollSpeed: undefined };
  if (introPhase === 'reveal') return { formation: 'u', color: 'primary', ...still };
  return { formation: 'u', color: 'neutral-900', ...still };
}

/** {@link resolvePanelTopMark}, memoised on its inputs. */
export function usePanelTopMark({ menuOpen, introPhase }: PanelTopMarkInput): PanelTopMarkState {
  return useMemo(() => resolvePanelTopMark({ menuOpen, introPhase }), [menuOpen, introPhase]);
}
