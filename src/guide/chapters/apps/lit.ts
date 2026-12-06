/**
 * @module guide/chapters/apps/lit
 * @description The lit-number state a marker's target and its legend row share, and the row gap each pane takes.
 * @see docs/guide.md
 */
import type React from 'react';
import { useState } from 'react';

/**
 * The link between a marker's target and its legend row. One number is lit at
 * a time, set by whichever side the reader's pointer or focus is on, and both
 * sides paint from it: the card takes a ring, the sentence a background.
 * Colour only, so nothing under the reader's eye moves.
 */
export interface Lit {
  lit: number | null;
  set: (n: number | null) => void;
  bind: (n: number) => {
    onPointerEnter: () => void;
    onPointerLeave: () => void;
    onFocus: () => void;
    onBlur: (event: React.FocusEvent<HTMLElement>) => void;
  };
}

/** One scene's lit number, and the handlers either side attaches. */
export function useLit(): Lit {
  const [lit, setLit] = useState<number | null>(null);
  const bind = (n: number) => ({
    onPointerEnter: () => setLit(n),
    onPointerLeave: () => setLit((current) => (current === n ? null : current)),
    onFocus: () => setLit(n),
    // Focus moving between two controls inside the same target is not a leave.
    onBlur: (event: React.FocusEvent<HTMLElement>) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      setLit((current) => (current === n ? null : current));
    },
  });
  return { lit, set: setLit, bind };
}

/**
 * The gap each pane puts between its rows, taken from the pane itself: the
 * group's Access pane stacks its assigned apps at `space-y-1.5`, the person's
 * Apps pane at `--sp-rung`, like every other rung of cards. The marker overlay
 * reads the same value, so a dot cannot drift off its row.
 */
export const ROW_GAP = {
  access: 'gap-1.5',
  rung: 'gap-(--sp-rung)',
} as const;
