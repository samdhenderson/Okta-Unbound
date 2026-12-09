/**
 * @module sidepanel/components/shared/ActionBarSelection
 * @description The selection bar an `ActionBar` crossfades into while rows are ticked on the
 * page: *× · N selected · the selection's verbs · More*.
 *
 * @remarks
 * - It occupies the same grid cell as the page's own action row, so the two swap in place and
 *   nothing below the strip moves. The swap is one recipe in `tailwind.css` (`.bar-swap` /
 *   `.bar-layer`): the leaving layer slides up and fades over `--dur-quick` on the exit curve,
 *   the arriving one rises into the space over `--dur-move` on the entrance curve, and
 *   `visibility` is held for the exit so the leaving layer stays painted while it fades. Under
 *   reduced motion the blanket rule shortens both to `1ms` and the hold is zeroed with it.
 * - The title is *N selected*, and `note` carries the caller's one sentence of scope beneath it
 *   (*3 more on other pages, not included*), a fact the shared strip cannot know. While the bar
 *   leaves, it keeps showing the last count it had, so the fade is of the bar the reader was
 *   looking at rather than of *0 selected*.
 * - A `flex` verb sits in the bar at the default width and moves behind the bar's own **More**
 *   below 400px (the same `width < 400px` line the density scope uses; the panel root is the
 *   viewport). A `tier` verb always lives there, and `expansion` follows them for what a
 *   descriptor cannot carry, such as the consequence sentence beside a danger verb.
 * - The bar's tier is its own region, separate from the page's, because the two hold different
 *   verbs over different objects. Only one of them can be open.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import Button from './Button';
import IconButton from './IconButton';
import Icon from './Icon';
import ActionBarAction from './ActionBarAction';
import { priorityOf, type ActionDescriptor } from './actionBarTypes';

/**
 * What turns an `ActionBar` into a selection bar. Pass it on a rung whose page
 * lists rows that can be ticked; `active` decides which of the two rows shows.
 */
export interface ActionSelectionBar {
  /**
   * Whether the selection bar is the row on screen. True while rows the bar acts
   * on are ticked; false crossfades back to the page's own verbs.
   */
  active: boolean;
  /** How many rows the bar acts on: the title's *N selected*. */
  count: number;
  /**
   * One sentence of scope under the title, written by the caller, such as
   * *3 more elsewhere, not included*. Omit when there is nothing to add.
   */
  note?: string;
  /** Accessible name for the bar's group, e.g. `"Actions for the ticked members"`. */
  ariaLabel: string;
  /** Accessible name for **×**, which unticks the rows the bar acts on. */
  clearLabel: string;
  /** Untick the rows the bar acts on; the bar crossfades back. */
  onClear: () => void;
  /**
   * The selection's verbs. `flex` sits in the bar at the default width and moves
   * behind the bar's **More** below 400px; `tier` always lives there. No label
   * carries a count: the title states it once.
   */
  actions: readonly ActionDescriptor[];
  /**
   * Arbitrary UI after the tier's verbs, for what a descriptor cannot carry, such as
   * a danger verb with its consequence stated beside it.
   */
  expansion?: React.ReactNode;
}

/** Below this the bar's `flex` verbs move behind its **More**, as the page's density does. */
// Media variants only, never a base `hidden`: `ActionBarAction`'s own `inline-flex`
// would race a base display utility, while a variant always sorts after it.
const NARROW_ONLY = '[@media(width>=400px)]:hidden';
const WIDE_ONLY = '[@media(width<400px)]:hidden';

/** Props for {@link SelectionBarLayer}. */
interface SelectionBarLayerProps {
  bar: ActionSelectionBar;
  /** The count to show, held at its last value while the bar leaves. */
  shownCount: number;
  /** The note to show, held with the count. */
  shownNote: string | undefined;
  /** The selection tier's id, for **More**'s `aria-controls`. */
  tierId: string;
  tierOpen: boolean;
  onToggleTier: () => void;
  /** Whether the bar has anything behind its **More** at any width. */
  hasTier: boolean;
  /** Whether it has something there only at the narrow width (its `flex` verbs). */
  hasNarrowTierOnly: boolean;
  layerRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * The bar's row, rendered into the shared cell beside the page row. `inert` and
 * `data-off` while the page row is the one on screen.
 */
export const SelectionBarLayer: React.FC<SelectionBarLayerProps> = ({
  bar,
  shownCount,
  shownNote,
  tierId,
  tierOpen,
  onToggleTier,
  hasTier,
  hasNarrowTierOnly,
  layerRef,
}) => {
  const inBar = bar.actions.filter((action) => priorityOf(action) !== 'tier');
  const moreClass = hasTier ? '' : NARROW_ONLY;
  return (
    <div
      ref={layerRef}
      role="group"
      aria-label={bar.ariaLabel}
      data-off={!bar.active}
      inert={!bar.active || undefined}
      // Out of the accessibility tree too while off: it is still painted during
      // the exit, and a hidden row must not be found by name.
      aria-hidden={!bar.active || undefined}
      className="bar-layer bar-layer-selection dock-row flex min-w-0 items-center gap-2"
      data-testid="action-bar-selection"
    >
      <IconButton label={bar.clearLabel} variant="ghost" size="sm" onClick={bar.onClear}>
        <Icon type="close" size="sm" />
      </IconButton>
      <div className="min-w-0 flex-1">
        {/* Polite: each tick re-states the count to a screen reader, as it does
            to the eye. Inert while the page row shows, so a hidden bar is silent. */}
        <p
          className="text-sm leading-tight font-semibold text-neutral-900 tabular-nums"
          aria-live="polite"
        >
          {shownCount.toLocaleString()} selected
        </p>
        {shownNote && (
          <p className="truncate text-xs leading-tight text-neutral-600" title={shownNote}>
            {shownNote}
          </p>
        )}
      </div>
      {inBar.map((action) => (
        // Icons dropped in the bar: the count and its scope sentence need the width.
        <ActionBarAction
          key={action.id}
          action={action}
          compact
          className={`dock-trail ${WIDE_ONLY}`}
        />
      ))}
      {(hasTier || hasNarrowTierOnly) && (
        <span className={`dock-trail ms-auto inline-flex items-center ${moreClass}`.trim()}>
          <span aria-hidden="true" className="mx-1 w-px self-stretch bg-neutral-200" />
          <Button
            variant="ghost"
            size="sm"
            icon="chevron-down"
            iconPosition="right"
            onClick={onToggleTier}
            expanded={tierOpen}
            controls={tierId}
            title={
              tierOpen
                ? 'Hide more actions for the selection'
                : 'Show more actions for the selection'
            }
            className="[&_svg]:transition-transform [&_svg]:duration-(--dur-quick) aria-expanded:[&_svg]:rotate-180"
          >
            More
          </Button>
        </span>
      )}
    </div>
  );
};

/** Props for {@link SelectionBarTier}. */
interface SelectionBarTierProps {
  bar: ActionSelectionBar;
  tierId: string;
  open: boolean;
}

/**
 * The bar's own disclosure, below the shared cell. The same `.disclose` shape as
 * the page's tier: mounted while closed, `0fr`, and `inert`.
 */
export const SelectionBarTier: React.FC<SelectionBarTierProps> = ({ bar, tierId, open }) => {
  const flexVerbs = bar.actions.filter((action) => priorityOf(action) !== 'tier');
  const tierVerbs = bar.actions.filter((action) => priorityOf(action) === 'tier');
  return (
    <div
      id={tierId}
      className="disclose"
      data-open={open}
      inert={!open || undefined}
      data-testid="action-bar-selection-tier"
    >
      <div>
        <div className="dock-reach space-y-3 border-t border-neutral-200 px-(--dock-pad) py-3">
          {(flexVerbs.length > 0 || tierVerbs.length > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {/* At the default width these sit in the bar itself. */}
              {flexVerbs.map((action) => (
                <ActionBarAction
                  key={action.id}
                  action={action}
                  variant="secondary"
                  className={NARROW_ONLY}
                />
              ))}
              {tierVerbs.map((action) => (
                <ActionBarAction key={action.id} action={action} variant="secondary" />
              ))}
            </div>
          )}
          {bar.expansion}
        </div>
      </div>
    </div>
  );
};
