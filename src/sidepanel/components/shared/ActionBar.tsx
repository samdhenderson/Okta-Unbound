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
 * Rows render in a fixed order: action row, {@link ActionBarProps.subRow},
 * {@link ActionBarProps.register}, then the disclosure tier. Both the action row
 * and the register overflow into that one tier behind the one **More** control.
 * Tier children stay mounted while closed, held out of the accessible tree with
 * `inert`, so closing it resets nothing.
 */
import React, { useCallback, useId, useRef, useState } from 'react';
import Button, { type ButtonSize, type ButtonVariant } from './Button';
import type { IconType } from '../shared/Icon';
import { useActionOverflow } from './useActionOverflow';

/**
 * Where an action is allowed to live when the bar runs out of room.
 *
 * - `pinned` — never overflows; the row wraps before this action leaves it.
 * - `flex` — overflows when it does not fit. The last declared leaves first.
 * - `tier` — never appears in the bar; it lives behind **More** from the start.
 */
export type ActionPriority = 'pinned' | 'flex' | 'tier';

/** One page-level verb. Data only — a descriptor carries no JSX. */
export interface ActionDescriptor {
  /** Stable identity: the width-cache key, the React key, and `data-action-id`. */
  id: string;
  /** Visible label and accessible name. Sentence case. */
  label: string;
  /** Leading glyph. Dropped from every bar action at once when the row tightens. */
  icon?: IconType;
  /** Defaults to `secondary`. At most one `primary` per strip. */
  variant?: ButtonVariant;
  onClick: () => void;
  disabled?: boolean;
  /**
   * Why the verb is unavailable, as one sentence. Stands the button down as
   * `aria-disabled` — focusable, announced, click suppressed — instead of the
   * natively `disabled` form a keyboard user cannot reach. See `Button`.
   */
  unavailableReason?: string;
  loading?: boolean;
  /** Native tooltip. Use it for the *why*, never to restate the label. */
  title?: string;
  /** Defaults to `flex` — except a `primary` action, which defaults to `pinned`. */
  priority?: ActionPriority;
  /** Optional test handle, rendered on the action's wrapper. */
  testId?: string;
}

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
  /** Extra classes merged after the layout classes. */
  className?: string;
  /** Optional test handle. */
  testId?: string;
}

/** A `primary` verb is the page's main action, so it defaults to never overflowing. */
const priorityOf = (action: ActionDescriptor): ActionPriority =>
  action.priority ?? (action.variant === 'primary' ? 'pinned' : 'flex');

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

/**
 * One action's button, wrapped so the wrapper can carry the measurement and
 * focus-recovery handles — `Button` takes an explicit prop list, so
 * `data-action-id` cannot go on it directly. An `inline-flex` span is the width of
 * the button it holds, so measuring the wrapper measures the button.
 */
const Action: React.FC<{
  action: ActionDescriptor;
  /** Drop the icon — set for every bar action at once, or not at all. */
  compact?: boolean;
  /** `full` / `compact` mark the two probe copies; omitted in the visible row. */
  measure?: 'full' | 'compact';
  /** Overridden to `secondary` in the tier, so the disclosure holds no second
      focal point. */
  variant?: ButtonVariant;
  /** `xs` in the selection register; `sm` — the strip's default — everywhere else. */
  size?: ButtonSize;
}> = ({ action, compact = false, measure, variant, size = 'sm' }) => (
  <span
    className="inline-flex"
    data-action-id={action.id}
    {...(measure ? { 'data-measure': measure } : {})}
    {...(action.testId ? { 'data-testid': action.testId } : {})}
  >
    <Button
      variant={variant ?? action.variant ?? 'secondary'}
      size={size}
      {...(compact || !action.icon ? {} : { icon: action.icon })}
      onClick={action.onClick}
      disabled={action.disabled ?? false}
      {...(action.unavailableReason !== undefined
        ? { unavailableReason: action.unavailableReason }
        : {})}
      loading={action.loading ?? false}
      {...(action.title ? { title: action.title } : {})}
    >
      {action.label}
    </Button>
  </span>
);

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
  className = '',
  testId,
}) => {
  const tierId = useId();
  const bandRef = useRef<HTMLDivElement>(null);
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
  const open = tierOpen ?? uncontrolledOpen;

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
  const hasActionRow = inBarActions.length > 0 || hasTier;
  const topPadding = hasActionRow ? '' : 'pt-3';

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
      {hasActionRow && (
        <div ref={rowRef} className="flex flex-wrap items-center gap-2 p-3">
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
              className="ms-auto inline-flex items-center"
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
        </div>
      )}

      {subRow !== undefined && (
        /* Same padding as the row above and no rule between them: a hairline
           here would read as the tier opening. */
        <div className={`px-3 pb-2 ${topPadding}`.trim()}>{subRow}</div>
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
          className={`flex flex-wrap items-center justify-end gap-2 px-3.5 pb-2 ${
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
