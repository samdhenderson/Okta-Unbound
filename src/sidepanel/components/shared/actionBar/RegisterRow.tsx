/**
 * @module sidepanel/components/shared/actionBar/RegisterRow
 * @description The selection register row of an `ActionBar`: the band's last row of selection verbs.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import Action from '../ActionBarAction';
import type { ActionDescriptor } from '../actionBarTypes';
import { REGISTER_BUTTON_SIZE } from '../actionBarSplit';

/*
 * The selection register: the band's last row, on the band's own surface
 * with no border, rule or wash above it. What marks it a different family
 * is the controls — page verbs are buttons at `sm`, selection furniture is
 * `link` at `xs`. Rendered whenever the caller passes a register, empty or
 * not, so the fit pass always has its width to measure. While it holds no
 * controls the band gives it no padding, so it takes no height and the
 * band's 12px rhythm holds.
 *
 * **Trailing, against the action row's leading.** The register carries no
 * counts — the list's own `ListCountLine` states them once, above the rows
 * — so this is a row of short controls with nothing anchoring it to the
 * left edge. Ranging it right sets it against the verbs above rather than
 * stacking two ragged-left rows that read as one broken column. Overflow
 * is measured from widths, never positions, so the split is unaffected.
 */
export const RegisterRow: React.FC<{
  ariaLabel: string;
  anchorRef: React.RefObject<HTMLElement | null>;
  actions: readonly ActionDescriptor[];
  compact: boolean;
  /** Vertical padding from the band's one rhythm; empty while the row holds no controls. */
  padding: string;
}> = ({ ariaLabel, anchorRef, actions, compact, padding }) => (
  <div
    role="group"
    aria-label={ariaLabel}
    data-testid="action-bar-register"
    className={`dock-row-end flex flex-wrap items-center justify-end gap-2 px-(--dock-pad) ${padding}`.trim()}
  >
    <span ref={anchorRef} aria-hidden="true" className="pointer-events-none absolute h-0 w-0" />
    {actions.map((action) => (
      <Action key={action.id} action={action} compact={compact} size={REGISTER_BUTTON_SIZE} />
    ))}
  </div>
);
