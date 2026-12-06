/**
 * @module guide/chapters/selection/useHotSpot
 * @description The hover state that ties a marked element to its legend line, and its types.
 * @see docs/guide.md
 */
import { useState } from 'react';

/**
 * A marker number qualified by its scene, so two scenes' number ones do not
 * light each other. `null` when nothing is lit.
 */
export type HotSpot = `${string}:${number}` | null;

/** Which marked element and legend line are lit right now, and how to change it. */
export interface HotProps {
  hot: HotSpot;
  onHot: (spot: HotSpot) => void;
}

/**
 * The reader's end of the tie between a marker and its legend line. Both
 * sides read the same `hot` value and set it on hover; the marked element
 * also sets it on focus, so tabbing into a frame lights the line for the
 * part you are in. Colour only, over `--dur-instant`: the sentence's padding
 * is constant and the ring is a shadow, so neither side moves.
 */
export function useHotSpot(): HotProps {
  const [hot, setHot] = useState<HotSpot>(null);
  return { hot, onHot: setHot };
}
