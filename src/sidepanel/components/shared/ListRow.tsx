/**
 * @module sidepanel/components/shared/ListRow
 * @description The card a list row sits in — border, radius, hover, padding, state.
 *
 * It owns the box and never the interior: the interiors genuinely differ from
 * row to row, while the box is what drifts. The interior's typography contract
 * lives in `docs/design-system.md`. The radius, resting border, hover border and
 * transition are fixed, with no prop to override them.
 *
 * A row whose `as`/`onClick` makes it the click target carries `.press
 * .press-subtle`; a row activated by an internal
 * {@link sidepanel/components/shared/StretchedButton} does not, since the
 * overlay has no visible box to depress and carries its own focus ring. `flash`
 * is a one-shot confirmation for a row that just committed a change
 * optimistically. `density`'s padding resolves against the `--sp-*` spacing
 * roles, so it tightens and relaxes with the panel width.
 *
 * `tone` marks a row as part of a staged change — `added` or `removed` — in an
 * editor, a confirm or a diff. The row cannot know which element of its
 * interior is the name, so a `removed` row strikes through the element the
 * feature marks with `data-row-primary`, and nothing else: the meta line, the
 * badge and an Undo control stay legible.
 *
 * `selection` makes the row tickable, and the row then draws its own selection
 * mark — one mechanism for every list, so no row hand-rolls a checkbox. The mark
 * is a real checkbox ({@link sidepanel/components/shared/Checkbox}'s `mark`
 * appearance) leading the header. How a tap behaves follows the nearest
 * {@link sidepanel/components/shared/selectMode.SelectModeScope}:
 *
 * - **Outside Select mode** a tap does what the row does. An unticked row's mark
 *   is collapsed to zero width and held `inert`, so it costs neither space nor a
 *   tab stop; a ticked row keeps its mark, which is how a pick stays visible
 *   while scrolling and how it is unticked without re-entering the mode.
 * - **In Select mode** every mark opens (`grid-template-columns` 0fr → 1fr, so the
 *   interior slides over rather than jumping), the row's own controls go
 *   `inert`, and a `<label>` for the checkbox covers the whole card — so a tap
 *   anywhere ticks, and the keyboard moves checkbox to checkbox. The label is
 *   `aria-hidden`: the checkbox already carries the name.
 *
 * The ticked look is the `selected` frame plus the mark's tick, never colour
 * alone; a ticked row's `state` is `selected` whatever the caller passed.
 *
 * `frame="flush"` is the same row inside one bordered container rather than a
 * card of its own — the `divide-y` surface `docs/component-primitives.md` sanctions, owned
 * here so no list hand-rolls it. The row drops its border and radius, draws a
 * `neutral-100` divider inset to its text edge (none under the last row), paints
 * its hover as a colour, and draws its focus ring inside itself so the
 * container's edge never cuts it.
 */
import React, { useId } from 'react';
import Checkbox from './Checkbox';
import { useSelectModeScope } from './selectMode';

/**
 * Row padding. `compact` is a dense scanning list (`GroupListItem`, `MemberRow`);
 * `comfortable` is a rich card with badges and a meta line (`AppListItem`,
 * `RuleCard`).
 *
 * This is a **content-density** selector, not a width one: it composes with the
 * `--sp-*` spacing system rather than competing with it. `compact` resolves to
 * the row role (`--sp-row-y`/`--sp-row-x`), `comfortable` to the card role
 * (`--sp-card`), so both still move together as the panel resizes.
 */
export type ListRowDensity = 'compact' | 'comfortable';

/**
 * Resting appearance.
 *
 * `selected` is a user choice (a checked row, a picked merge survivor);
 * `highlighted` is a transient deep-link target the app scrolled to. They are
 * distinct because a highlight fades and a selection does not.
 */
export type ListRowState = 'default' | 'selected' | 'highlighted';

/**
 * A staged change the row belongs to. Paint only — a strikethrough is not
 * spoken, so the interior must also *say* it (a `Removed` badge), which is how
 * the edit, merge and move surfaces use it.
 */
export type ListRowTone = 'added' | 'removed';

/** Element the row renders as. */
export type ListRowAs = 'div' | 'li' | 'a' | 'button';

/**
 * Whether the row is its own card (`card`, the default) or one of several rows
 * sharing a bordered container (`flush`).
 */
export type ListRowFrame = 'card' | 'flush';

/**
 * What makes a row tickable. Pass it only where the row can be ticked — no
 * `selection`, no mark, the same rule a row's optional verbs follow.
 */
export interface ListRowSelection {
  /** Whether the row is ticked. */
  checked: boolean;
  /** Tick or untick it. */
  onToggle: () => void;
  /** The checkbox's accessible name — `Select Ada Lovelace`, naming the row. */
  label: string;
  /**
   * Overrides the nearest scope's Select mode. For a story or a test that pins
   * one state; a list leaves it to its `SelectModeScope`.
   */
  mode?: boolean;
}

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

/** The chrome every carded row shares — radius and border only; the transition is picked below. */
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
 * A static row's hover-border transition — `transition-colors`, so nothing but
 * the border animates.
 *
 * Interactive rows use `.press` instead, never both: a Tailwind `transition-*`
 * utility sits in a later cascade layer than `.press`'s `@layer components`
 * rule and would silently override its tuned `:active` timing.
 */
const restingTransitionClass = 'transition-colors duration-(--dur-instant)';

/**
 * Response motion for a whole-row activation — `.press-subtle` flattens the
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

/** Props for {@link ListRow}. */
export interface ListRowProps {
  /** The row's content — owned by the feature, not by this component. */
  children: React.ReactNode;
  /** Padding scale. Defaults to `comfortable`. */
  density?: ListRowDensity;
  /**
   * `card` (default): the row is its own bordered card. `flush`: one of several
   * rows inside a single bordered container, divided by an inset rule. A flush row
   * takes no `body` or `selection`.
   */
  frame?: ListRowFrame;
  /** Resting appearance. Defaults to `default`. Ignored while {@link ListRowProps.tone} is set. */
  state?: ListRowState;
  /**
   * A staged change this row belongs to — `added` paints a success fill and
   * border, `removed` a danger fill and border and strikes through the
   * interior element marked `data-row-primary`. Overrides `state`'s paint.
   * Omitted for a row that is not part of a change.
   */
  tone?: ListRowTone;
  /**
   * One-shot success confirmation (`animate-affirm-flash`) — a row that was just
   * added or changed. Transient by nature; pair it with a timer that clears the
   * flag, or the row keeps its confirmation forever.
   */
  flash?: boolean;
  /**
   * Element to render. `li` inside a `ul`/`ol`, `a` for a real navigation, and
   * `button` when the whole row activates something.
   *
   * Prefer {@link sidepanel/components/shared/StretchedButton} over `as="button"`
   * when the row contains its **own** controls: a button cannot legally contain a
   * checkbox or another button, and axe reports `nested-interactive` when it does.
   * Defaults to `div`.
   */
  as?: ListRowAs;
  /**
   * A region below the header — inside the row's border, outside its padding, as
   * an expandable row needs.
   *
   * Passing it moves the density padding off the container and onto an inner
   * wrapper around `children`, and adds `overflow-hidden` so a body animating
   * from `0fr` clips against the rounded corners.
   */
  body?: React.ReactNode;
  /**
   * Extra classes on the header wrapper `body` creates. Layout and interaction
   * only — the padding is already supplied by `density`.
   *
   * With {@link ListRowProps.selection} it styles the interior box beside the
   * selection mark instead, with or without `body` — so a row's layout classes
   * belong here, not on `className`, once the row is tickable. Otherwise ignored
   * without `body`, since there is no separate header to style.
   */
  headerClassName?: string;
  /**
   * Click handler on the header region alone, for an expandable row whose header
   * toggles it. Separate from {@link ListRowProps.onClick}, which covers the whole
   * card and would also fire on clicks inside the expanded body. It receives the
   * click, so a header holding its own links and buttons can let those act alone.
   */
  onHeaderClick?: (event: React.MouseEvent<HTMLElement>) => void;
  /**
   * Activation handler. Supplying it makes the row interactive — it gains a
   * pointer cursor and a focus ring — so pass an interactive `as` with it.
   */
  onClick?: () => void;
  /** `href` for `as="a"`. Ignored otherwise. */
  href?: string;
  /** Link target for `as="a"`. `_blank` also sets `rel="noopener noreferrer"`. */
  target?: string;
  /** Accessible name, when the visible content does not provide a sufficient one. */
  ariaLabel?: string;
  /**
   * ARIA role, when the row is a member of a composite widget rather than a
   * plain list item — `radio` inside a `radiogroup`, for one.
   *
   * Pair it with {@link ListRowProps.ariaChecked}: a `radio` that never reports
   * its state paints a selection a screen reader cannot hear, and
   * {@link ListRowProps.state} is paint alone.
   */
  role?: string;
  /**
   * `-1` takes an interactive row out of the tab order, for a row inside a
   * composite widget that moves focus itself — a `menuitem` in the launchpad.
   * Omit for an ordinary row.
   */
  tabIndex?: -1;
  /** Selected state for a row whose {@link ListRowProps.role} takes one. */
  ariaChecked?: boolean;
  /**
   * `aria-selected` for a `role="option"` row in a listbox. Pair it with
   * {@link ListRowProps.id}, which the field's `aria-activedescendant` names.
   */
  ariaSelected?: boolean;
  /**
   * The row's `id`, for an option the owning field points at with
   * `aria-activedescendant`.
   */
  id?: string;
  /**
   * Pointer-down handler that receives the event, so it can call
   * `preventDefault()` and keep focus in the field that owns the listbox — the
   * click lands after the blur that would already have closed the list. It is
   * the mouse event, not a pointer event, because only `mousedown`'s default
   * action moves focus. Does not make the row interactive.
   */
  onMouseDown?: React.MouseEventHandler<HTMLElement>;
  /**
   * Toggle state for an `as="button"` row the reader can press and press again
   * to undo. Pair it with {@link ListRowProps.state} for the paint.
   */
  ariaPressed?: boolean;
  /**
   * `aria-expanded` for an `as="button"` row that opens something in place — a
   * chooser below it. Pair it with {@link ListRowProps.ariaControls}.
   */
  ariaExpanded?: boolean;
  /** `aria-controls`: the `id` of what the row opens, while it is open. */
  ariaControls?: string;
  /**
   * `aria-current="true"`: the row is the one another view points at (the
   * event an Activity picture has selected). Pair it with
   * `state="highlighted"` for the paint; the attribute is what a screen reader
   * and a test read.
   */
  ariaCurrent?: boolean;
  /** `aria-haspopup`: the kind of panel the row opens. */
  ariaHasPopup?: 'dialog' | 'listbox' | 'menu';
  /** Tooltip text. */
  title?: string;
  /** `id` of the element describing this row, for an interactive row in a list. */
  describedBy?: string;
  /** Extra classes merged after the resolved chrome — layout only, never colour. */
  className?: string;
  /** Escape hatch for row-identity attributes (`data-group-id`, `data-rule-id`). */
  dataAttributes?: Record<string, string>;
  /**
   * Ref to the row element itself, for a row that must listen on its own card —
   * `RuleCard` clears its `flash` on the card's `animationend`.
   */
  elementRef?: React.Ref<HTMLElement>;
  /** Test id applied to the row element. */
  testId?: string;
  /**
   * Makes the row tickable: a leading selection mark, and a whole-row tap target
   * while the list is in Select mode. See the module docs. Requires a
   * non-interactive `as` — a button or link cannot contain a checkbox.
   */
  selection?: ListRowSelection;
}

/**
 * The ring a tickable row draws while its checkbox holds keyboard focus — on
 * the card rather than the 18px mark, because the card is what a tap ticks.
 */
const selectionFocusClasses =
  'has-[[data-select-input]_input:focus-visible]:outline-2 ' +
  'has-[[data-select-input]_input:focus-visible]:outline-offset-2 ' +
  'has-[[data-select-input]_input:focus-visible]:outline-primary';

/**
 * The leading mark. `data-shown` drives the width/opacity transition in
 * `tailwind.css` (`.select-mark`); the trailing gap lives inside the clipped
 * column so a collapsed mark leaves no stray gap behind it.
 */
const SelectionMarkColumn: React.FC<{
  selection: ListRowSelection;
  shown: boolean;
  inputId: string;
  /** Set while the list is in Select mode: Escape on the checkbox leaves it. */
  onEscape?: () => void;
}> = ({ selection, shown, inputId, onEscape }) => (
  // `relative z-10`: above a `StretchedButton` overlay in the interior, so a
  // ticked row's mark stays pressable outside Select mode.
  <div className="select-mark relative z-10" data-shown={shown} inert={!shown || undefined}>
    <div>
      <span
        className="flex pe-(--sp-field) pt-0.5"
        data-select-input
        onKeyDown={
          onEscape
            ? (event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                onEscape();
              }
            : undefined
        }
      >
        <Checkbox
          appearance="mark"
          id={inputId}
          checked={selection.checked}
          onChange={() => selection.onToggle()}
          aria-label={selection.label}
        />
      </span>
    </div>
  </div>
);

/** A list row's card: border, radius, hover, padding, and resting state. */
const ListRow: React.FC<ListRowProps> = ({
  children,
  density = 'comfortable',
  frame = 'card',
  state = 'default',
  tone,
  flash = false,
  as = 'div',
  body,
  headerClassName = '',
  onHeaderClick,
  onClick,
  href,
  target,
  ariaLabel,
  role,
  tabIndex,
  ariaChecked,
  ariaSelected,
  id,
  onMouseDown,
  ariaPressed,
  ariaExpanded,
  ariaControls,
  ariaCurrent,
  ariaHasPopup,
  title,
  describedBy,
  className = '',
  dataAttributes,
  elementRef,
  testId,
  selection,
}) => {
  const scope = useSelectModeScope();
  const inputId = useId();
  const selecting = selection !== undefined && (selection.mode ?? scope.active);
  const markShown = selection !== undefined && (selecting || selection.checked);
  // A deep-link highlight outranks a tick: it is the row the app scrolled to.
  const resolvedState: ListRowState =
    selection?.checked && state !== 'highlighted' ? 'selected' : state;

  // A row is interactive when it can be activated by the user directly — not when
  // a `StretchedButton` sits on top of it, which carries its own focus ring.
  const interactive = as === 'button' || as === 'a' || onClick !== undefined;

  // With a body, the padding belongs to the header rather than the card, and the
  // card clips so a `0fr` disclose body cannot escape the rounded corners.
  const hasBody = body !== undefined && body !== null;

  const classes = (
    frame === 'flush'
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
          selection ? `relative ${selectionFocusClasses}` : '',
          interactive ? interactiveClasses : '',
          elementClasses[as] ?? '',
          flash ? 'animate-affirm-flash' : '',
          className,
        ]
  )
    .filter(Boolean)
    .join(' ');

  /*
    With a selection, the mark leads and the caller's interior sits beside it in
    its own box, so `headerClassName` keeps laying out exactly what it laid out
    before — and that box is what goes `inert` while a tap means "tick".
  */
  const header = selection ? (
    <div className="flex items-start">
      <SelectionMarkColumn
        selection={selection}
        shown={markShown}
        inputId={inputId}
        onEscape={selecting ? scope.exit : undefined}
      />
      <div
        className={['min-w-0 flex-1', headerClassName].filter(Boolean).join(' ')}
        inert={selecting || undefined}
      >
        {children}
      </div>
    </div>
  ) : null;

  const content = hasBody ? (
    <>
      <div
        className={[densityClasses[density], selection ? '' : headerClassName]
          .filter(Boolean)
          .join(' ')}
        onClick={selecting ? undefined : onHeaderClick}
      >
        {header ?? children}
      </div>
      {selection ? <div inert={selecting || undefined}>{body}</div> : body}
    </>
  ) : (
    (header ?? children)
  );

  /*
    The whole-row target: a label for the row's checkbox, over everything, only
    while a tap means "tick". `aria-hidden` because the checkbox is the control;
    this is a larger place to press it.
  */
  const rowTarget = selecting ? (
    <label
      htmlFor={inputId}
      aria-hidden="true"
      className="absolute inset-0 z-30 cursor-pointer rounded-md"
    />
  ) : null;

  const shared = {
    className: classes,
    onClick,
    title,
    'aria-label': ariaLabel,
    role,
    tabIndex,
    'aria-checked': ariaChecked,
    'aria-selected': ariaSelected,
    id,
    onMouseDown,
    'aria-pressed': ariaPressed,
    'aria-expanded': ariaExpanded,
    'aria-controls': ariaControls,
    'aria-current': ariaCurrent ? ('true' as const) : undefined,
    'aria-haspopup': ariaHasPopup,
    'aria-describedby': describedBy,
    'data-testid': testId,
    ...dataAttributes,
  };

  // One `React.Ref<HTMLElement>` serves every branch; each element type wants its
  // own narrower ref, so the cast is per-branch rather than the prop being loose.
  if (as === 'button') {
    // Explicit `type`: a bare <button> inside a form defaults to submit.
    return (
      <button type="button" ref={elementRef as React.Ref<HTMLButtonElement>} {...shared}>
        {content}
      </button>
    );
  }

  if (as === 'a') {
    return (
      <a
        href={href}
        target={target}
        // Tabnabbing guard, applied here rather than left to each call site.
        rel={target === '_blank' ? 'noopener noreferrer' : undefined}
        ref={elementRef as React.Ref<HTMLAnchorElement>}
        {...shared}
      >
        {content}
        {rowTarget}
      </a>
    );
  }

  if (as === 'li') {
    return (
      <li ref={elementRef as React.Ref<HTMLLIElement>} {...shared}>
        {content}
        {rowTarget}
      </li>
    );
  }

  return (
    <div ref={elementRef as React.Ref<HTMLDivElement>} {...shared}>
      {content}
      {rowTarget}
    </div>
  );
};

export default ListRow;
