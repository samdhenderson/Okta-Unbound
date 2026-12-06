/**
 * @module sidepanel/components/entityActivity/usePictureSelection
 * @description A picture's playhead and selection, pinned per read.
 *
 * @remarks
 * - Every picture opens with a selection (`docs/activity.md` §Pictures): the view computes
 *   its opening, a mark and the playhead on it, and this hook pins it the first time the
 *   read is drawn.
 * - While the opening read is still landing pages (`settling`), the opening follows what
 *   each page adds (a "two places" sign-in on page 2 outranks the latest one on page 1)
 *   until the reader selects or moves the playhead. Their choice is never moved.
 * - After that the playhead moves only when the reader moves it. A read made from the
 *   readout (a day's check-ins, a group's apps, older pages) never moves it.
 * - A new key (a new window, or a read the opening depends on arriving) opens afresh.
 *
 * @see docs/activity.md
 */
import { useState } from 'react';
import { markRef, markStart, type InstrumentLane } from '../../activity/instrument';
import type { InstrumentSelection, InstrumentStop } from '../../activity/instrumentStops';

/** Where a picture opens: a playhead, and the selection on it. */
export interface PictureOpening {
  at: number;
  selected: InstrumentSelection | null;
}

/** What {@link usePictureSelection} hands the picture. */
export interface PictureSelection extends PictureOpening {
  /** Free time: the playhead moves and the selection clears. */
  setAt: (at: number) => void;
  /** Select a stop and put the playhead on it. */
  select: (stop: InstrumentStop) => void;
  /** Replace both, as an opening does (a landing that found its stop late). */
  open: (opening: PictureOpening) => void;
}

/** Two openings land on the same moment and the same selection. */
function sameOpening(a: PictureOpening, b: PictureOpening): boolean {
  const x = a.selected;
  const y = b.selected;
  if (a.at !== b.at) return false;
  if (x === null || y === null) return x === y;
  return (
    x.anchor === y.anchor &&
    x.through === y.through &&
    (x.itemIds ?? []).join('|') === (y.itemIds ?? []).join('|')
  );
}

/**
 * Hold one picture's playhead and selection.
 *
 * @param key - What the opening belongs to: the window, plus anything the
 *   opening reads; `null` while nothing is drawn.
 * @param opening - Where to open, or `null` while it cannot be known.
 * @param fallback - The playhead with no opening (the window's end).
 * @param settling - The opening read is still landing pages: an opening the
 *   reader has not moved follows it.
 */
export function usePictureSelection(
  key: string | null,
  opening: PictureOpening | null,
  fallback: number,
  settling = false,
): PictureSelection {
  const [pick, setPick] = useState<(PictureOpening & { key: string; byReader: boolean }) | null>(
    null,
  );
  // Pinned during render, the documented way to derive state from a new key.
  if (
    key !== null &&
    opening !== null &&
    (pick === null ||
      pick.key !== key ||
      (settling && !pick.byReader && !sameOpening(pick, opening)))
  )
    setPick({ key, ...opening, byReader: false });
  const live = pick !== null && pick.key === key ? pick : opening;
  const write = (next: PictureOpening) => {
    if (key !== null) setPick({ key, ...next, byReader: true });
  };
  return {
    at: live?.at ?? fallback,
    selected: live?.selected ?? null,
    setAt: (at) => write({ at, selected: null }),
    select: (stop) => write({ at: stop.at, selected: { anchor: stop.key } }),
    open: write,
  };
}

/**
 * Open on the mark at a moment (the first lane's, when several lanes have one) or,
 * with none there, the newest mark at or before it; free time at `at` when there is
 * none at all.
 *
 * @param lanes - The picture's lanes.
 * @param at - The moment the view chose (its latest action, its busiest hour).
 */
export function openingOn(lanes: readonly InstrumentLane[], at: number): PictureOpening {
  let best: { lane: string; key: string; start: number } | null = null;
  for (const lane of lanes) {
    for (const mark of lane.marks) {
      const start = markStart(mark);
      if (start > at || (best && start <= best.start)) continue;
      best = { lane: lane.key, key: mark.key, start };
    }
  }
  return best
    ? { at: best.start, selected: { anchor: markRef(best.lane, best.key) } }
    : { at, selected: null };
}
