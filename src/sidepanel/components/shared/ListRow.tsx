/**
 * @module sidepanel/components/shared/ListRow
 * @description The card a list row sits in: border, radius, hover, padding and state. Use it for every list row, so no list hand-rolls a row container.
 *
 * @remarks
 * - It owns the box and never the interior. The interior's typography contract lives in `docs/component-primitives.md`.
 * - The radius, resting border, hover border and transition are fixed, with no prop to override them.
 * - `density` padding resolves against the `--sp-*` spacing roles, so it tightens and relaxes with the panel width.
 * - A row whose `as` or `onClick` makes it the click target carries `.press .press-subtle`. A row activated by an internal {@link sidepanel/components/shared/StretchedButton} does not, since the overlay has no visible box to depress and carries its own focus ring.
 * - `tone` marks a staged change, `selection` makes the row tickable, and `frame="flush"` puts it inside a shared container. Each is described on its prop.
 *
 * @see docs/component-primitives.md
 */
import React, { useId } from 'react';
import { useSelectModeScope } from './selectMode';
import { buildListRowClasses, listRowDensityClass } from './ListRowClasses';
import type { ListRowFrameRule, ListRowProps, ListRowState } from './ListRowTypes';
import { SelectionMarkColumn } from './listRow/SelectionMarkColumn';

export type {
  ListRowDensity,
  ListRowFrame,
  ListRowState,
  ListRowTone,
  ListRowAs,
  ListRowProps,
  ListRowSelection,
} from './ListRowTypes';

/** A list row's card: border, radius, hover, padding, and resting state. */
const ListRow: React.FC<ListRowProps & ListRowFrameRule> = ({
  children,
  density = 'card',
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
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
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

  const classes = buildListRowClasses({
    frame,
    density,
    tone,
    resolvedState,
    interactive,
    hasBody,
    selecting,
    tickable: selection !== undefined,
    as,
    flash,
    className,
  });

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
        className={[listRowDensityClass(density), selection ? '' : headerClassName]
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
    onPointerEnter,
    onPointerLeave,
    onFocus,
    onBlur,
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
