/**
 * @module sidepanel/components/shared/ListRowClasses
 * @description The Tailwind class maps for `ListRow`'s density, state, tone and frame, and the function that composes them into one row's class string.
 * @see docs/component-primitives.md
 */
import type {
  ListRowAs,
  ListRowDensity,
  ListRowFrame,
  ListRowState,
  ListRowTone,
} from './ListRowTypes';

const densityClasses: Record<ListRowDensity, string> = {
  compact: 'py-(--sp-row-y) px-(--sp-row-x)',
  comfortable: 'p-(--sp-card)',
};

const stateClasses: Record<ListRowState, string> = {
  default: 'border-neutral-200 bg-white',
  selected: 'border-primary bg-primary-light',
  highlighted: 'border-primary bg-primary-light ring-2 ring-primary ring-offset-2',
};

/**
 * Tone fills replace the state fill rather than layering on it: a staged row is
 * read for its change, and a primary-light selection under a success-light add
 * would be a third colour meaning neither.
 *
 * `removed` strikes through the interior element marked `data-row-primary`.
 */
const toneClasses: Record<ListRowTone, string> = {
  added: 'border-success bg-success-light',
  removed: 'border-danger bg-danger-light [&_[data-row-primary]]:line-through',
};

/** The chrome every carded row shares (radius and border only); the transition is picked below. */
const baseClasses = 'rounded-md border';

/**
 * A flush row's chrome: no border or radius of its own, and a divider inset to the
 * row's text edge, drawn inside the row so it adds no height. The last row of a
 * run draws none.
 */
const flushClasses =
  'relative after:pointer-events-none after:absolute after:bottom-0 after:right-0 ' +
  'after:left-(--sp-row-x) after:h-px after:bg-neutral-100 last:after:hidden';

/** A flush row's resting fills: the container's white, or a selection's tint. */
const flushStateClasses: Record<ListRowState, string> = {
  default: 'bg-white',
  selected: 'bg-primary-light',
  highlighted: 'bg-primary-light',
};

/**
 * A flush row the reader can press: a colour-only response (the container, not the
 * row, is the card) and a ring drawn 3px inside the row.
 */
const flushInteractiveClasses =
  'w-full text-left cursor-pointer transition-colors duration-(--dur-instant) ' +
  'hover:bg-neutral-50/60 active:bg-neutral-50 focus-visible:outline-2 ' +
  'focus-visible:-outline-offset-5 focus-visible:outline-primary';

/**
 * A static row's hover-border transition, `transition-colors`, so nothing but
 * the border animates.
 *
 * Interactive rows use `.press` instead, never both: a Tailwind `transition-*`
 * utility sits in a later cascade layer than `.press`'s `@layer components`
 * rule and would silently override its tuned `:active` timing.
 */
const restingTransitionClass = 'transition-colors duration-(--dur-instant)';

/**
 * Response motion for a whole-row activation: `.press-subtle` flattens the
 * depress scale to `.995`, since a row is a much wider target than a button.
 * Applied only when the row is itself the click target.
 */
const pressClasses = 'press press-subtle';

/**
 * The one hover treatment, applied to `default` rows only: a `selected` or
 * `highlighted` row already carries `border-primary`, and repainting it
 * `neutral-500` on hover would make the row look less selected. Cursor and focus
 * ring still apply everywhere.
 */
const hoverBorderClass = 'hover:border-neutral-500';

/** Applied only when the row is itself the click target. */
const interactiveClasses =
  'w-full text-left cursor-pointer ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/**
 * `block` on the anchor: an `<a>` is inline by default, so without it the row's
 * padding would not affect line height and `w-full` would do nothing.
 */
const elementClasses: Partial<Record<ListRowAs, string>> = {
  a: 'block',
};

/**
 * The ring a tickable row draws while its checkbox holds keyboard focus, on
 * the card rather than the 18px mark, because the card is what a tap ticks.
 */
const selectionFocusClasses =
  'has-[[data-select-input]_input:focus-visible]:outline-2 ' +
  'has-[[data-select-input]_input:focus-visible]:outline-offset-2 ' +
  'has-[[data-select-input]_input:focus-visible]:outline-primary';

interface RowClassInput {
  frame: ListRowFrame;
  density: ListRowDensity;
  tone: ListRowTone | undefined;
  resolvedState: ListRowState;
  interactive: boolean;
  hasBody: boolean;
  selecting: boolean;
  tickable: boolean;
  as: ListRowAs;
  flash: boolean;
  className: string;
}

/** The row element's full class string for one combination of props. */
export const buildListRowClasses = ({
  frame,
  density,
  tone,
  resolvedState,
  interactive,
  hasBody,
  selecting,
  tickable,
  as,
  flash,
  className,
}: RowClassInput): string =>
  (frame === 'flush'
    ? [
        flushClasses,
        densityClasses[density],
        tone ? toneClasses[tone] : flushStateClasses[resolvedState],
        interactive ? flushInteractiveClasses : '',
        elementClasses[as] ?? '',
        flash ? 'animate-affirm-flash' : '',
        className,
      ]
    : [
        baseClasses,
        interactive ? pressClasses : restingTransitionClass,
        hasBody ? 'overflow-hidden' : densityClasses[density],
        tone ? toneClasses[tone] : stateClasses[resolvedState],
        // A toned row keeps its tone's border on hover: repainting it neutral would
        // read as the change being dropped. In Select mode the hover previews the
        // tick a tap would make, rather than the open a tap no longer does.
        resolvedState === 'default' && !tone
          ? selecting
            ? 'hover:border-primary-highlight'
            : hoverBorderClass
          : '',
        tickable ? `relative ${selectionFocusClasses}` : '',
        interactive ? interactiveClasses : '',
        elementClasses[as] ?? '',
        flash ? 'animate-affirm-flash' : '',
        className,
      ]
  )
    .filter(Boolean)
    .join(' ');

/** The padding a body-bearing row's header wrapper takes. */
export const listRowDensityClass = (density: ListRowDensity): string => densityClasses[density];
