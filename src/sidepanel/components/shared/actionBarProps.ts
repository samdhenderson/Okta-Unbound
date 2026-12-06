/**
 * @module sidepanel/components/shared/actionBarProps
 * @description The props an `ActionBar` takes, and the selection register it can carry.
 *
 * @remarks
 * - `ActionBar` re-exports both, so a caller imports them from there.
 *
 * @see docs/action-bars.md
 */
import type React from 'react';
import type { ActionSelectionBar } from './ActionBarSelection';
import type { ActionDescriptor } from './actionBarTypes';

/**
 * The selection register: the strip's row of verbs whose object is the reader's
 * selection rather than the page.
 */
export interface ActionRegister {
  /** Accessible name for the register's group, e.g. `"Selection actions"`. */
  ariaLabel: string;
  /**
   * The selection-scoped verbs, in reading order. **Selection furniture is not
   * one of them:** `Select all` and `Deselect all` live on the rung's
   * `ListCountRow`, beside the figures they act on. What is left here is verbs
   * whose object is the ticked rows.
   *
   * The leading position is a safety property. Everything here appears and
   * disappears with the selection size, so position one must hold the verb whose
   * worst outcome is another click, never a destructive one, which would land
   * under the pixel a harmless verb occupied a tick earlier.
   *
   * **No label here carries a count.** How many rows the filter matched and how
   * many are ticked are the rung's `ListCountRow`'s to state, once, above the
   * list. A number written in two places can disagree with itself, and a label
   * that grows a digit re-measures the row it sits in.
   */
  actions: readonly ActionDescriptor[];
}

/** Props for {@link ActionBar}. */
export interface ActionBarProps {
  /**
   * The page's verbs, ordered by weight. Exactly one `variant="primary"` (the
   * page's main verb); the rest `secondary`. Order matters twice: it is the
   * reading order, and the tail is what overflows first.
   */
  actions: readonly ActionDescriptor[];
  /** Accessible name for the group, e.g. `"Actions for Jane Doe"`. */
  ariaLabel: string;
  /**
   * Pin below the page header while the page scrolls under it, merging into that
   * header as it docks. Defaults to `true`; `false` (a fixed region, or a story
   * with nothing to scroll) also opts out of the merge.
   */
  sticky?: boolean;
  /**
   * Always-visible caller UI rendered inside the band, directly beneath the action
   * row. A list rung's search field is the case it exists for. It rides the merge
   * with the rest of the band, so keep it to one row: a tall sub-row makes a tall
   * pinned band in a 360px panel. It may carry JSX because it is never measured.
   */
  subRow?: React.ReactNode;
  /**
   * The selection register, rendered below {@link ActionBarProps.subRow} and above
   * the tier. Pass it whenever the rung has a selection at all, not only once
   * something is ticked: the row holds its space in both states, so the first tick
   * adds controls rather than pushing the list down.
   */
  register?: ActionRegister;
  /**
   * Arbitrary caller UI for the tier, appended below any actions that overflowed
   * there. It is why the tier is a region rather than a `role="menu"`.
   */
  expansion?: React.ReactNode;
  /** Whether the tier is open. Omit to let the strip own the state. */
  tierOpen?: boolean;
  /** Initial open state when uncontrolled. Defaults to `false`. */
  defaultTierOpen?: boolean;
  /** Called with the next open state whenever the disclosure is toggled. */
  onTierOpenChange?: (open: boolean) => void;
  /**
   * The selection bar the action row crossfades into while rows on the page are
   * ticked. Pass it on a rung whose page lists tickable rows, in every state:
   * `active` decides which row shows, and the shared cell holds its height in
   * both, so the swap never pushes the page down.
   */
  selectionBar?: ActionSelectionBar;
  /** Extra classes merged after the layout classes. */
  className?: string;
  /** Optional test handle. */
  testId?: string;
}
