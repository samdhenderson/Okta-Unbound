/**
 * @module sidepanel/components/shared/ListRowTypes
 * @description The prop and variant types of `ListRow`: density, state, tone, element, frame, selection and the full props interface.
 * @see docs/component-primitives.md
 */
import type React from 'react';

/**
 * Row padding, named for the spacing role it resolves to. `row` is a dense scanning
 * list (`GroupListItem`, `MemberRow`) on `--sp-row-y`/`--sp-row-x`; `card` is a rich
 * card with badges and a meta line (`AppListItem`, `RuleCard`) on `--sp-card`.
 *
 * The values are not the panel's width scopes (`compact`, `default`, `comfortable` in
 * `docs/design-system.md`): both paddings still move with the panel as it resizes.
 */
export type ListRowDensity = 'row' | 'card';

/**
 * Resting appearance.
 *
 * `selected` is a user choice (a checked row, a picked merge survivor);
 * `highlighted` is a transient deep-link target the app scrolled to. They are
 * distinct because a highlight fades and a selection does not.
 */
export type ListRowState = 'default' | 'selected' | 'highlighted';

/**
 * A staged change the row belongs to. Paint only: a strikethrough is not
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
 * What makes a row tickable. Pass it only where the row can be ticked. No
 * `selection`, no mark, the same rule a row's optional verbs follow.
 */
export interface ListRowSelection {
  /** Whether the row is ticked. */
  checked: boolean;
  /** Tick or untick it. */
  onToggle: () => void;
  /** The checkbox's accessible name, naming the row: `Select Ada Lovelace`. */
  label: string;
  /**
   * Overrides the nearest scope's Select mode. For a story or a test that pins
   * one state; a list leaves it to its `SelectModeScope`.
   */
  mode?: boolean;
}

/** Props for {@link ListRow}. */
export interface ListRowProps {
  /** The row's content, owned by the feature, not by this component. */
  children: React.ReactNode;
  /** Padding scale. Defaults to `card`. */
  density?: ListRowDensity;
  /**
   * `card` (default): the row is its own bordered card. `flush`: one of several
   * rows inside a single bordered container, divided by an inset rule. A flush row
   * takes no `body` or `selection`.
   *
   * A flush row drops its border and radius, draws a `neutral-100` divider inset to
   * its text edge (none under the last row), paints its hover as a colour, and draws
   * its focus ring inside itself so the container's edge never cuts it.
   */
  frame?: ListRowFrame;
  /** Resting appearance. Defaults to `default`. Ignored while {@link ListRowProps.tone} is set. */
  state?: ListRowState;
  /**
   * A staged change this row belongs to, in an editor, a confirm or a diff.
   * `added` paints a success fill and border. `removed` paints a danger fill and
   * border and strikes through the interior element marked `data-row-primary`
   * and nothing else, so the meta line, the badge and an Undo control stay
   * legible. Overrides `state`'s paint. Omitted for a row that is not part of a change.
   */
  tone?: ListRowTone;
  /**
   * One-shot success confirmation (`animate-affirm-flash`) for a row that just
   * committed a change optimistically. Pair it with a timer that clears the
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
   * A region below the header, inside the row's border and outside its padding, as
   * an expandable row needs.
   *
   * Passing it moves the density padding off the container and onto an inner
   * wrapper around `children`, and adds `overflow-hidden` so a body animating
   * from `0fr` clips against the rounded corners.
   */
  body?: React.ReactNode;
  /**
   * Extra classes on the header wrapper `body` creates. Layout and interaction
   * only; the padding is already supplied by `density`.
   *
   * With {@link ListRowProps.selection} it styles the interior box beside the
   * selection mark instead, with or without `body`, so a row's layout classes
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
   * Activation handler. Supplying it makes the row interactive: it gains a
   * pointer cursor and a focus ring, so pass an interactive `as` with it.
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
   * plain list item: `radio` inside a `radiogroup`, for one.
   *
   * Pair it with {@link ListRowProps.ariaChecked}: a `radio` that never reports
   * its state paints a selection a screen reader cannot hear, and
   * {@link ListRowProps.state} is paint alone.
   */
  role?: string;
  /**
   * `-1` takes an interactive row out of the tab order, for a row inside a
   * composite widget that moves focus itself: a `menuitem` in the launchpad.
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
   * `preventDefault()` and keep focus in the field that owns the listbox. The
   * click lands after the blur that would already have closed the list. It is
   * the mouse event, not a pointer event, because only `mousedown`'s default
   * action moves focus. Does not make the row interactive.
   */
  onMouseDown?: React.MouseEventHandler<HTMLElement>;
  /**
   * Pointer or focus reaching the row or anything in it, a stretched button included. For a
   * row that reports what is pointed at; they do not make the row interactive.
   */
  onPointerEnter?: React.PointerEventHandler<HTMLElement>;
  onPointerLeave?: React.PointerEventHandler<HTMLElement>;
  onFocus?: React.FocusEventHandler<HTMLElement>;
  onBlur?: React.FocusEventHandler<HTMLElement>;
  /**
   * Toggle state for an `as="button"` row the reader can press and press again
   * to undo. Pair it with {@link ListRowProps.state} for the paint.
   */
  ariaPressed?: boolean;
  /**
   * `aria-expanded` for an `as="button"` row that opens something in place, a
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
  /** Extra classes merged after the resolved chrome: layout only, never colour. */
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
   * Makes the row tickable. The row draws its own selection mark, a real checkbox
   * (`Checkbox`'s `mark` appearance) leading the header, so no row hand-rolls one.
   * Requires a non-interactive `as`: a button or link cannot contain a checkbox.
   *
   * How a tap behaves follows the nearest `SelectModeScope`
   * ({@link sidepanel/components/shared/selectMode.SelectModeScope}):
   *
   * - **Outside Select mode** a tap does what the row does. An unticked row's mark
   *   is collapsed to zero width and held `inert`, so it costs neither space nor a
   *   tab stop. A ticked row keeps its mark, so a pick stays visible while
   *   scrolling and is unticked without re-entering the mode.
   * - **In Select mode** every mark opens (`grid-template-columns` 0fr to 1fr, so
   *   the interior slides over rather than jumping), the row's own controls go
   *   `inert`, and a `<label>` for the checkbox covers the whole card. A tap
   *   anywhere ticks, and the keyboard moves checkbox to checkbox. The label is
   *   `aria-hidden`: the checkbox already carries the name.
   *
   * The ticked look is the `selected` frame plus the mark's tick, never colour
   * alone. A ticked row's `state` is `selected` unless it is `highlighted`, which
   * outranks a tick.
   */
  selection?: ListRowSelection;
}

/**
 * What a flush row may not carry. Intersected with {@link ListRowProps} on the
 * component, so `frame="flush"` with a `body` or a `selection` does not compile.
 */
export type ListRowFrameRule =
  { frame?: 'card' } | { frame: 'flush'; body?: never; selection?: never };
