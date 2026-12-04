/**
 * @module sidepanel/components/shared/ActionBar
 * @description The page-level action strip of a detail view: a verb whose object
 * is the whole page belongs here, a verb scoped to one section belongs in that
 * section's `DetailSection.actions` slot.
 *
 * Actions are passed as {@link ActionDescriptor} data rather than children so the
 * strip can measure them and re-split the row as the panel resizes — everything,
 * then icons dropped, then the tail moved behind **More**. The arithmetic is
 * {@link sidepanel/components/shared/actionBarFit.fitActions} and the measuring is
 * {@link sidepanel/components/shared/useActionOverflow.useActionOverflow}. A
 * descriptor therefore carries no JSX; arbitrary UI goes in
 * {@link ActionBarProps.expansion}.
 *
 * The band is the second sticky band: `top` resolves to `--header-h` (default
 * `0px`) and it sits at `z-30`, above the page header, so the docking merge
 * paints over the seam where the two meet. The merge itself is a CSS scroll-driven
 * animation driven by the zero-size view-timeline sentinel this component renders
 * beside the band; the geometry lives in `.dock-band` / `.dock-sentinel` in
 * `tailwind.css`. `sticky={false}` renders no sentinel and never docks.
 *
 * Docked, the verbs travel onto the column's edge on the same timeline, by a
 * distance `tailwind.css` derives from the measured bleed. The classes here only say
 * which way each piece goes: `.dock-row` (leading items move toward the start),
 * `.dock-trail` and `.dock-row-end` (**More** and the register move toward the end), and
 * `.dock-reach` (the full-width sub-row widens). Every row's inline padding is
 * `--dock-pad`, the variable the travel is computed from, so the two cannot drift.
 *
 * Sticky, the band publishes its measured height as `--strip-h` on its tab's
 * `[data-header-scope]`, the way `PageHeader` publishes `--header-h`, so a row can be
 * scrolled to land just below the docked strip: `var(--header-h, 0px) +
 * var(--strip-h, 0px)`. A tab keeps every rung's strip mounted, so only the strip on
 * screen holds it; on a rung with no strip it is unset and reads as `0px`.
 *
 * Rows render in a fixed order: action row, {@link ActionBarProps.subRow},
 * {@link ActionBarProps.register}, then the disclosure tier. Both the action row
 * and the register overflow into that one tier behind the one **More** control.
 * Tier children stay mounted while closed, held out of the accessible tree with
 * `inert`, so closing it resets nothing.
 *
 * {@link ActionBarProps.selectionBar} lets the action row turn into a selection
 * bar while rows on the page are ticked — the two share one grid cell and
 * crossfade in place, so nothing below the strip moves
 * ({@link sidepanel/components/shared/ActionBarSelection}). While the selection
 * bar shows, the page's tier is closed and its row is `inert`; when the bar
 * leaves, its own tier closes with it. Focus that was inside the row going
 * `inert` moves to the first control of the row arriving, so a keyboard user is
 * never left on a control that has stopped existing.
 */
import React, { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import Button, { type ButtonSize } from './Button';
import { useActionOverflow } from './useActionOverflow';
import { usePublishedHeight } from '../../hooks/usePublishedHeight';
import ActionBarAction from './ActionBarAction';
import { SelectionBarLayer, SelectionBarTier, type ActionSelectionBar } from './ActionBarSelection';
import { priorityOf, type ActionDescriptor, type ActionPriority } from './actionBarTypes';

/** Whether a selection bar has anything behind its **More** at the default width. */
function selectionTierHasContent(bar: ActionSelectionBar): boolean {
  const hasExpansion = bar.expansion !== undefined && bar.expansion !== null;
  return hasExpansion || bar.actions.some((action) => priorityOf(action) === 'tier');
}

/** Whether its `flex` verbs alone would fill that tier, below 400px. */
function selectionTierHasNarrowContent(bar: ActionSelectionBar): boolean {
  return bar.actions.some((action) => priorityOf(action) !== 'tier');
}

export type { ActionDescriptor, ActionPriority, ActionSelectionBar };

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
   * The leading position is still a safety property. Everything here appears and
   * disappears with the selection size, so position one must hold the verb whose
   * worst outcome is another click — never a destructive one, which would land
   * under the pixel a harmless verb occupied a tick earlier.
   *
   * **No label here carries a count.** How many rows the filter matched and how
   * many are ticked are the rung's `ListCountRow`'s to state, once, above the
   * list. A number written in two places is one that can disagree with itself,
   * and a label that grows a digit re-measures the row it sits in.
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
   * row — a list rung's search field is the case it exists for. It rides the merge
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
   * ticked. Pass it on a rung whose page lists tickable rows, in every state —
   * `active` decides which row shows, and the shared cell holds its height in
   * both, so the swap never pushes the page down.
   */
  selectionBar?: ActionSelectionBar;
  /** Extra classes merged after the layout classes. */
  className?: string;
  /** Optional test handle. */
  testId?: string;
}

/**
 * Split one row's descriptors into what the fit pass may see and what it may not.
 * Shared by the action row and the register so both read `pinned`/`flex`/`tier`
 * the same way.
 */
const splitByPriority = (
  actions: readonly ActionDescriptor[],
): { ordered: ActionDescriptor[]; pinned: number; tierOnly: ActionDescriptor[] } => {
  const barEligible = actions.filter((a) => priorityOf(a) !== 'tier');
  const pinnedActions = barEligible.filter((a) => priorityOf(a) === 'pinned');
  return {
    ordered: [...pinnedActions, ...barEligible.filter((a) => priorityOf(a) === 'flex')],
    pinned: pinnedActions.length,
    tierOnly: actions.filter((a) => priorityOf(a) === 'tier'),
  };
};

/**
 * The register renders one size below the action row (24px against 36px), which
 * is what marks it subordinate to the page's own verbs. Declared once because the
 * visible row and its measurement probe must agree; see {@link MeasureProbe}.
 */
const REGISTER_BUTTON_SIZE = 'xs' as const;

/** The strip's one descriptor-to-button renderer; see `ActionBarAction`. */
const Action = ActionBarAction;

/**
 * One row's hidden measurement probe. Never measure inside the real row:
 * `Button` is `flex: 0 1 auto`, so a width-constrained wrapping row reports the
 * shrunk width, not the natural one. Absolutely positioned so it adds no layout,
 * `max-content` + `nowrap` so nothing shrinks, and `aria-hidden`+`inert` so the
 * stylesheet-free jsdom run does not find every action three times.
 *
 * `cluster` is rendered only for the row that owns the **More** control; the
 * register overflows into the action row's tier and is charged no trailing box.
 */
const MeasureProbe: React.FC<{
  actions: readonly ActionDescriptor[];
  cluster: boolean;
  probeRef: React.RefObject<HTMLDivElement | null>;
  /** Must match the size the measured row renders at, or the fit arithmetic
      reads widths from a different button. */
  size?: ButtonSize;
}> = ({ actions, cluster, probeRef, size }) => (
  <div
    ref={probeRef}
    aria-hidden="true"
    inert
    className="pointer-events-none invisible absolute top-0 left-0 flex w-max items-center gap-2 whitespace-nowrap"
  >
    {actions.map((action) => (
      <Action key={`f-${action.id}`} action={action} measure="full" {...(size ? { size } : {})} />
    ))}
    {actions.map((action) => (
      <Action
        key={`c-${action.id}`}
        action={action}
        compact
        measure="compact"
        {...(size ? { size } : {})}
      />
    ))}
    {cluster && (
      <span className="inline-flex items-center" data-measure="cluster">
        <span aria-hidden="true" className="mx-1 w-px self-stretch bg-neutral-200" />
        <Button variant="ghost" size="sm" icon="chevron-down" iconPosition="right">
          More
        </Button>
      </span>
    )}
  </div>
);

/**
 * The sticky strip of page-level actions, rendered beneath the header and above
 * the detail sections.
 *
 * @example
 * ```tsx
 * <ActionBar
 *   ariaLabel={`Actions for ${userDisplayName(user)}`}
 *   actions={[
 *     { id: 'add', label: 'Add group', icon: 'plus', variant: 'primary', onClick: onAddToGroup },
 *     { id: 'compare', label: 'Compare', icon: 'users', onClick: onCompare },
 *   ]}
 *   expansion={<UserLifecycleActions {...lifecycle} />}
 * />
 * ```
 */
const ActionBar: React.FC<ActionBarProps> = ({
  actions,
  ariaLabel,
  sticky = true,
  subRow,
  register,
  expansion,
  tierOpen,
  defaultTierOpen = false,
  onTierOpenChange,
  selectionBar,
  className = '',
  testId,
}) => {
  const tierId = useId();
  const selectionTierId = useId();
  const pageLayerRef = useRef<HTMLDivElement>(null);
  const selectionLayerRef = useRef<HTMLDivElement>(null);
  const selecting = selectionBar?.active ?? false;
  const [selectionTierOpen, setSelectionTierOpen] = useState(false);
  /*
    The count and note the bar shows, held at their last values while it leaves:
    the fade is of the bar the reader was looking at, not of "0 selected".
    Derived during render, not in an effect.
  */
  const [held, setHeld] = useState({ count: selectionBar?.count ?? 0, note: selectionBar?.note });
  if (
    selecting &&
    selectionBar &&
    (held.count !== selectionBar.count || held.note !== selectionBar.note)
  ) {
    setHeld({ count: selectionBar.count, note: selectionBar.note });
  }
  // The bar's tier closes when the bar leaves, so it never reopens on a later tick.
  if (!selecting && selectionTierOpen) setSelectionTierOpen(false);
  const bandRef = useRef<HTMLDivElement>(null);
  usePublishedHeight(bandRef, '--strip-h', {
    scopeSelector: '[data-header-scope]',
    enabled: sticky,
    shared: true,
  });
  const rowRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const clusterRef = useRef<HTMLElement | null>(null);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const registerProbeRef = useRef<HTMLDivElement>(null);
  /*
   * The register's stand-in for a trailing cluster. `useActionOverflow` finds the
   * row it is fitting by walking up from the cluster it was handed; without this
   * marker its fallback would hand the register the action row's box. Zero-size and
   * out of flow, so it costs no `gap-2` step and does not move the wrap point.
   */
  const registerAnchorRef = useRef<HTMLElement | null>(null);

  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultTierOpen);
  // The page's tier is closed while the selection bar shows: its verbs act on the
  // page, and the reader is now acting on the ticked rows.
  const open = (tierOpen ?? uncontrolledOpen) && !selecting;

  /*
    Focus never stays on a control that just went `inert`. Whichever layer is
    leaving, if it (or its tier) held focus, the first control of the arriving
    layer takes it. Layout effect: before paint, so no frame shows focus lost.
  */
  const wasSelecting = useRef(selecting);
  useLayoutEffect(() => {
    if (wasSelecting.current === selecting) return;
    wasSelecting.current = selecting;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return;
    const leaving = selecting ? pageLayerRef.current : selectionLayerRef.current;
    const leavingTier = document.getElementById(selecting ? tierId : selectionTierId);
    if (!leaving?.contains(active) && !leavingTier?.contains(active)) return;
    const arriving = selecting ? selectionLayerRef.current : pageLayerRef.current;
    arriving?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
  }, [selecting, tierId, selectionTierId]);

  const toggle = useCallback(() => {
    const next = !open;
    if (tierOpen === undefined) setUncontrolledOpen(next);
    onTierOpenChange?.(next);
  }, [open, tierOpen, onTierOpenChange]);

  // Pinned first, then flex, each in declaration order; the measured split then
  // takes from the tail.
  const { ordered, pinned, tierOnly } = splitByPriority(actions);
  const registerSplit = splitByPriority(register?.actions ?? []);

  // The tier exists regardless of overflow when the caller put something in it,
  // including the register's own `tier` verbs.
  const tierAlwaysPresent =
    expansion !== undefined || tierOnly.length > 0 || registerSplit.tierOnly.length > 0;

  /*
   * The register's fit pass runs first: anything it overflows makes the **More**
   * control real, so the action row must pay for that control's width even when
   * nothing of its own overflowed. The dependency runs only this way, which is what
   * lets the two rows overflow independently.
   */
  const registerFit = useActionOverflow(registerSplit.ordered, {
    pinned: registerSplit.pinned,
    tierAlwaysPresent,
    tierOpen: open,
    refs: {
      band: bandRef,
      probe: registerProbeRef,
      sentinel: sentinelRef,
      cluster: registerAnchorRef,
      // The one **More**, in the action row — where focus lands when a register
      // verb overflows.
      more: moreRef,
    },
  });
  const registerInBar = registerSplit.ordered.slice(0, registerFit.inBar);
  const registerOverflowed = [
    ...registerSplit.ordered.slice(registerFit.inBar),
    ...registerSplit.tierOnly,
  ];

  const { inBar, compact, measuring } = useActionOverflow(ordered, {
    pinned,
    tierAlwaysPresent: tierAlwaysPresent || registerOverflowed.length > 0,
    tierOpen: open,
    refs: {
      band: bandRef,
      probe: probeRef,
      sentinel: sentinelRef,
      cluster: clusterRef,
      more: moreRef,
    },
  });

  const inBarActions = ordered.slice(0, inBar);
  const overflowed = [...ordered.slice(inBar), ...tierOnly, ...registerOverflowed];
  const hasTier = overflowed.length > 0 || expansion !== undefined;

  /*
    A rung whose verbs are all selection-scoped declares an empty `actions` array
    and a register. Rendering the row anyway would draw a band of padding above
    nothing — an empty row is not a row, in the same sense a fact that has not
    loaded is not `0`. The rows below take the top padding back when it goes.
  */
  const hasActionRow = inBarActions.length > 0 || hasTier || selectionBar !== undefined;
  const topPadding = hasActionRow ? '' : 'pt-3';

  const pageRowContent = (
    <>
      {inBarActions.map((action) => (
        <Action key={action.id} action={action} compact={compact} />
      ))}

      {hasTier && (
        // A callback ref, because `Button` does not forward one; the button is
        // attached by the time this runs, so the query needs no effect.
        <span
          ref={(node) => {
            clusterRef.current = node;
            moreRef.current = node?.querySelector('button') ?? null;
          }}
          /* `ms-auto` parks separator and control together at the trailing
           edge; the separator is inside this span so the margin cannot leave
           it behind. */
          className="dock-trail ms-auto inline-flex items-center"
        >
          <span aria-hidden="true" className="mx-1 w-px self-stretch bg-neutral-200" />
          <Button
            variant="ghost"
            size="sm"
            icon="chevron-down"
            iconPosition="right"
            onClick={toggle}
            expanded={open}
            controls={tierId}
            title={open ? 'Hide more actions' : 'Show more actions'}
            // Rotated, never swapped: a glyph or label that changes with state
            // changes the cluster width the fit arithmetic assumes is constant.
            className="[&_svg]:transition-transform [&_svg]:duration-(--dur-quick) aria-expanded:[&_svg]:rotate-180"
          >
            More
          </Button>
        </span>
      )}
    </>
  );

  const band = (
    <div
      ref={bandRef}
      role="group"
      aria-label={ariaLabel}
      data-testid={testId}
      className={`
      dock-band
      ${
        sticky
          ? // `z-30`: above the page header (`z-20`) so the merge paints over the seam
            // between them, still below the panel top (`z-40`, outside the scroller).
            'sticky top-[var(--header-h,0px)] z-30'
          : ''
      }
      ${className}
    `
        .trim()
        .replace(/\s+/g, ' ')}
    >
      {/* The padding lives here, not on the band, so the tier can draw its
          separator edge to edge. */}
      {hasActionRow &&
        (selectionBar ? (
          /*
            One grid cell, two rows: the page's verbs and the selection bar,
            crossfading in place (`.bar-swap` in `tailwind.css`). The padding is
            on the cell, so the fit pass reads the same budget it always did.
          */
          <div className="bar-swap px-(--dock-pad) py-3" data-selecting={selecting}>
            <div
              ref={(node) => {
                rowRef.current = node;
                pageLayerRef.current = node;
              }}
              data-off={selecting}
              inert={selecting || undefined}
              aria-hidden={selecting || undefined}
              className="bar-layer bar-layer-page dock-row flex flex-wrap items-center gap-2"
            >
              {pageRowContent}
            </div>
            <SelectionBarLayer
              bar={selectionBar}
              shownCount={held.count}
              shownNote={held.note}
              tierId={selectionTierId}
              tierOpen={selectionTierOpen}
              onToggleTier={() => setSelectionTierOpen((was) => !was)}
              hasTier={selectionTierHasContent(selectionBar)}
              hasNarrowTierOnly={selectionTierHasNarrowContent(selectionBar)}
              layerRef={selectionLayerRef}
            />
          </div>
        ) : (
          <div
            ref={rowRef}
            className="dock-row flex flex-wrap items-center gap-2 px-(--dock-pad) py-3"
          >
            {pageRowContent}
          </div>
        ))}

      {subRow !== undefined && (
        /* Same padding as the row above and no rule between them: a hairline
           here would read as the tier opening. */
        <div className={`dock-reach px-(--dock-pad) pb-2 ${topPadding}`.trim()}>{subRow}</div>
      )}

      {register !== undefined && (
        /*
         * The selection register: the band's last row, on the band's own surface
         * with no border, rule or wash above it. What marks it a different family
         * is the controls — page verbs are buttons at `sm`, selection furniture is
         * `link` at `xs`. Rendered whenever the caller passes a register, empty or
         * not, so ticking the first row adds controls to a row that already exists
         * instead of pushing the list down under the pointer.
         *
         * **Trailing, against the action row's leading.** The register carries no
         * counts — the list's own `ListCountLine` states them once, above the rows
         * — so this is a row of short controls with nothing anchoring it to the
         * left edge. Ranging it right sets it against the verbs above rather than
         * stacking two ragged-left rows that read as one broken column. Overflow
         * is measured from widths, never positions, so the split is unaffected.
         */
        <div
          role="group"
          aria-label={register.ariaLabel}
          data-testid="action-bar-register"
          className={`dock-row-end flex flex-wrap items-center justify-end gap-2 px-(--dock-pad) pb-2 ${
            subRow === undefined ? topPadding : ''
          }`.trim()}
        >
          <span
            ref={registerAnchorRef}
            aria-hidden="true"
            className="pointer-events-none absolute h-0 w-0"
          />
          {registerInBar.map((action) => (
            <Action
              key={action.id}
              action={action}
              compact={registerFit.compact}
              size={REGISTER_BUTTON_SIZE}
            />
          ))}
        </div>
      )}

      {/* `.disclose` animates `grid-template-rows` between 0fr and 1fr, so the height
          animates with no JS measurement. Its direct child is the clipping row; padding
          and separator live one level further in so they are clipped rather than holding
          the row open at 0fr.

          Rendered unconditionally, even with nothing to disclose: a region that appears
          only once it has content materialises under the pointer that just ticked a
          checkbox, so the next click lands one row off. Closed it is `0fr`, so holding
          the space costs no height. */}
      <div
        id={tierId}
        className="disclose"
        // Never open without content: `More` is absent when the tier is empty, but the
        // tier can also empty *while* open as a selection clears.
        data-open={open && hasTier}
        inert={!open || !hasTier || undefined}
      >
        <div>
          <div className="space-y-3 border-t border-neutral-200 px-2.5 py-3">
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

      {selectionBar && (
        <SelectionBarTier bar={selectionBar} tierId={selectionTierId} open={selectionTierOpen} />
      )}

      {measuring && <MeasureProbe actions={ordered} cluster probeRef={probeRef} />}
      {/* Unconditional on `register`: without one, the second fit pass still needs
          an empty probe to read once and settle. */}
      {registerFit.measuring && (
        <MeasureProbe
          actions={registerSplit.ordered}
          cluster={false}
          probeRef={registerProbeRef}
          size={REGISTER_BUTTON_SIZE}
        />
      )}
    </div>
  );

  if (!sticky) return band;

  return (
    <>
      {/* The docking sentinel: a zero-size float at the strip's undocked position,
          publishing the `--dock-progress` view timeline the merge runs on. It must be
          a sibling of the band, whose shared parent hoists the timeline name with
          `timeline-scope`. See `.dock-sentinel` in `tailwind.css`. */}
      <div ref={sentinelRef} aria-hidden="true" className="dock-sentinel" />
      {band}
    </>
  );
};

export default ActionBar;
