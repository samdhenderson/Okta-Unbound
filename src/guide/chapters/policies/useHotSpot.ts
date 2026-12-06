/**
 * @module guide/chapters/policies/useHotSpot
 * @description The state behind the Policies chapter's marker-to-legend tie: which marked element and legend line are lit, one holder per scene.
 * @see docs/guide.md
 */
import { useState } from 'react';

/**
 * A marker number qualified by its scene, so the two scenes' number ones do
 * not light each other. `null` when nothing is lit.
 */
export type HotSpot = `${string}:${number}` | null;

/** Which marked element and legend line are lit right now, and how to change it. */
export interface HotProps {
  hot: HotSpot;
  onHot: (spot: HotSpot) => void;
}

/**
 * The reader's end of the tie between a marker and its legend line.
 *
 * Both sides read the same `hot` value and set it on hover; the marked element
 * also sets it on focus, so tabbing to a card's toggle lights its line. The
 * tint is a colour change only, over `--dur-instant`: the legend line's
 * padding is constant, so the text never shifts, and the element's ring is a
 * shadow, so the thing a marker points at stays exactly where it was.
 */
export function useHotSpot(): HotProps {
  const [hot, setHot] = useState<HotSpot>(null);
  return { hot, onHot: setHot };
}
