/**
 * @module guide/chapters/history/hotSpot
 * @description The state behind the tie between a marked element and its legend line.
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
 * The reader's end of the tie between a marker and its legend line. Both sides
 * read the same `hot` value and set it on hover; the marked element also sets
 * it on focus, so tabbing to a row's chevron lights its line. The tint is a
 * colour change over `--dur-instant` and the ring is a shadow, so neither side
 * shifts by a pixel while it lights.
 */
export function useHotSpot(): HotProps {
  const [hot, setHot] = useState<HotSpot>(null);
  return { hot, onHot: setHot };
}
