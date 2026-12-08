/**
 * @module sidepanel/components/shared/ActionBar
 * @description The page-level action strip of a detail view. A verb whose object is the whole
 * page belongs here; a verb scoped to one section belongs in that section's
 * `DetailSection.actions` slot.
 *
 * @remarks
 * - Actions are passed as {@link ActionDescriptor} data, not children, so the strip can measure
 *   them and re-split the row as the panel resizes: everything, then icons dropped, then the tail
 *   moved behind **More**. The arithmetic is `actionBarFit.fitActions` and the measuring is
 *   `useActionOverflow`. A descriptor carries no JSX; arbitrary UI goes in
 *   {@link ActionBarProps.expansion}.
 * - The band is the second sticky band: `top` resolves to `--header-h` (default `0px`) and it
 *   sits at `z-30`, above the page header, so the docking merge paints over the seam where the two
 *   meet. The merge is a CSS scroll-driven animation driven by the zero-size view-timeline
 *   sentinel this component renders beside the band (`.dock-band` / `.dock-sentinel` in
 *   `tailwind.css`). `sticky={false}` renders no sentinel and never docks.
 * - Docked, the verbs travel onto the column's edge on the same timeline, by a distance
 *   `tailwind.css` derives from the measured bleed. The classes here only say which way each
 *   piece goes: `.dock-row` (leading items move toward the start), `.dock-trail` and
 *   `.dock-row-end` (**More** and the register move toward the end), and `.dock-reach` (the
 *   full-width sub-row and the open tier widen). Every row's inline padding is `--dock-pad`, the variable the
 *   travel is computed from, so the two cannot drift.
 * - Sticky, the band publishes its measured height as `--strip-h` on its tab's
 *   `[data-header-scope]`, the way `PageHeader` publishes `--header-h`, so a row can be scrolled
 *   to land just below the docked strip: `var(--header-h, 0px) + var(--strip-h, 0px)`. A tab
 *   keeps every rung's strip mounted, so only the strip on screen holds it; on a rung with no
 *   strip it is unset and reads as `0px`.
 * - Rows render in a fixed order: action row, {@link ActionBarProps.subRow},
 *   {@link ActionBarProps.register}, then the disclosure tier. The action row and the register
 *   overflow into that one tier behind the one **More** control. Tier children stay mounted while
 *   closed, held out of the accessible tree with `inert`, so closing it resets nothing.
 * - {@link ActionBarProps.selectionBar} lets the action row turn into a selection bar while rows
 *   on the page are ticked (`ActionBarSelection`). The two share one grid cell and crossfade in
 *   place, so nothing below the strip moves. While the selection bar shows, the page's tier is
 *   closed and its row is `inert`; when the bar leaves, its own tier closes with it. Focus that
 *   was inside the row going `inert` moves to the first control of the row arriving.
 *
 * @see docs/action-bars.md
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import Button from './Button';
import { useActionOverflow } from './useActionOverflow';
import { usePublishedHeight } from '../../hooks/usePublishedHeight';
import ActionBarAction from './ActionBarAction';
import { SelectionBarLayer, SelectionBarTier, type ActionSelectionBar } from './ActionBarSelection';
import type { ActionDescriptor, ActionPriority } from './actionBarTypes';
import type { ActionBarProps } from './actionBarProps';
import {
  REGISTER_BUTTON_SIZE,
  selectionTierHasContent,
  selectionTierHasNarrowContent,
  splitByPriority,
} from './actionBarSplit';
import { useActionBarSelectionSwap } from './useActionBarSelectionSwap';
import { MeasureProbe } from './actionBar/MeasureProbe';
import { RegisterRow } from './actionBar/RegisterRow';
import { DisclosureTier } from './actionBar/DisclosureTier';
import { createLogger } from '../../../shared/utils/logger';

export type { ActionDescriptor, ActionPriority, ActionSelectionBar };
export type { ActionBarProps, ActionRegister } from './actionBarProps';

/** The strip's one descriptor-to-button renderer; see `ActionBarAction`. */
const Action = ActionBarAction;

/**
 * The band's one vertical rhythm. Every row ends 12px above whatever follows it and
 * the first row starts 12px below the border, so a band reads 12 · 12 · 12 whichever
 * rows a caller fills. Rows never pick their own vertical padding.
 */
const rowPadding = (first: boolean): string => (first ? 'py-3' : 'pb-3');

const log = createLogger('ActionBar');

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
  testId,
}) => {
  const tierId = useId();
  const selectionTierId = useId();
  const {
    pageLayerRef,
    selectionLayerRef,
    selecting,
    selectionTierOpen,
    setSelectionTierOpen,
    held,
  } = useActionBarSelectionSwap(selectionBar, tierId, selectionTierId);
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

  // A sticky strip docks only as the first child of the box its list is in, which
  // is what `Rung` renders. Anything else scrolls away with its wrapper. Unit tests
  // render wrappers alone on purpose; ESLint guards placement there.
  useEffect(() => {
    if (!import.meta.env.DEV || import.meta.env.MODE === 'test' || !sticky) return;
    const host = sentinelRef.current?.parentElement;
    if (host && !host.hasAttribute('data-rung')) {
      // The test id, never the label: a label can carry a person's name.
      log.warn(`${testId ?? 'A strip'} is sticky but not a Rung's strip, so it cannot dock.`);
    }
  }, [sticky, testId]);

  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultTierOpen);
  // The page's tier is closed while the selection bar shows: its verbs act on the
  // page, and the reader is now acting on the ticked rows.
  const open = (tierOpen ?? uncontrolledOpen) && !selecting;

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
  // A register whose verbs all overflowed, or that has none yet, draws no row.
  const hasRegisterRow = registerInBar.length > 0;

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
          <div
            className={`bar-swap px-(--dock-pad) ${rowPadding(true)}`}
            data-selecting={selecting}
          >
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
            className={`dock-row flex flex-wrap items-center gap-2 px-(--dock-pad) ${rowPadding(true)}`}
          >
            {pageRowContent}
          </div>
        ))}

      {subRow !== undefined && (
        /* No rule above it: a hairline here would read as the tier opening. */
        <div className={`dock-reach px-(--dock-pad) ${rowPadding(!hasActionRow)}`}>{subRow}</div>
      )}

      {register !== undefined && (
        <RegisterRow
          ariaLabel={register.ariaLabel}
          anchorRef={registerAnchorRef}
          actions={registerInBar}
          compact={registerFit.compact}
          padding={hasRegisterRow ? rowPadding(!hasActionRow && subRow === undefined) : ''}
        />
      )}

      <DisclosureTier
        id={tierId}
        open={open}
        hasTier={hasTier}
        overflowed={overflowed}
        expansion={expansion}
      />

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
