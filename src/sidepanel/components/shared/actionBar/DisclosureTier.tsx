/**
 * @module sidepanel/components/shared/actionBar/DisclosureTier
 * @description The tier behind an `ActionBar`'s **More** control: overflowed verbs, then the caller's expansion.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import Action from '../ActionBarAction';
import type { ActionDescriptor } from '../actionBarTypes';

/* `.disclose` animates `grid-template-rows` between 0fr and 1fr, so the height
   animates with no JS measurement. Its direct child is the clipping row; padding
   and separator live one level further in so they are clipped rather than holding
   the row open at 0fr. The padding is the band's `--dock-pad` and the wrapper is a
   `.dock-reach`, so docked, the tier's controls travel to the column's edge with the
   verbs above them.

   Rendered unconditionally, even with nothing to disclose: a region that appears
   only once it has content materialises under the pointer that just ticked a
   checkbox, so the next click lands one row off. Closed it is `0fr`, so holding
   the space costs no height. */
export const DisclosureTier: React.FC<{
  id: string;
  open: boolean;
  hasTier: boolean;
  overflowed: readonly ActionDescriptor[];
  expansion: React.ReactNode;
}> = ({ id, open, hasTier, overflowed, expansion }) => (
  <div
    id={id}
    className="disclose"
    // Never open without content: `More` is absent when the tier is empty, but the
    // tier can also empty *while* open as a selection clears.
    data-open={open && hasTier}
    inert={!open || !hasTier || undefined}
  >
    <div>
      <div className="dock-reach space-y-3 border-t border-neutral-200 px-(--dock-pad) py-3">
        {overflowed.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {overflowed.map((action) => (
              <Action key={action.id} action={action} variant="secondary" />
            ))}
          </div>
        )}
        {overflowed.length > 0 && expansion !== undefined && (
          <div className="h-px bg-neutral-200" />
        )}
        {expansion}
      </div>
    </div>
  </div>
);
