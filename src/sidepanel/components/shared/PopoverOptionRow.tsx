/**
 * @module sidepanel/components/shared/PopoverOptionRow
 * @description One `role="option"` row in a `Popover`'s listbox: the label on the left, a short
 * meta on the right, and, for a disabled option, the reason underneath.
 *
 * @remarks
 * - The row is a `<div role="option">`, never a `<button>`. Focus stays on the popover's search
 *   field (or its listbox) and the active row is pointed at with `aria-activedescendant`, so an
 *   option must not be focusable or interactive itself: a `<button>` inside `role="option"` is
 *   axe's `nested-interactive`.
 * - `explorer/PathCombobox`'s rows follow the same rule (`docs/components.md`, "Combobox rows").
 *
 * @see docs/components.md
 */
import React, { useEffect, useRef } from 'react';
import Icon from './Icon';

/** One choice in a {@link PopoverSection}. */
export interface PopoverOption {
  /** Stable key, unique within the popover. Never rendered. */
  id: string;
  /** What the option does or names. Rendered as React text, so tenant text is safe here. */
  label: React.ReactNode;
  /** A short fact on the right edge: an attribute's path, a type, a count. */
  meta?: string;
  /** Set `meta` in the mono face, for code (`user.department`, `String.toLowerCase`). */
  metaMono?: boolean;
  /**
   * Marks the current choice with a ✓ and `aria-selected`. Omit on an option
   * that is not part of a choose-one set.
   */
  checked?: boolean;
  /**
   * Makes the option unavailable and says why, underneath its label. A disabled
   * option stays visible and reachable by the arrow keys, but cannot run; it is never hidden.
   */
  disabledReason?: string;
  /** Run the option. The popover closes first, so this may open the next one. */
  onSelect: () => void;
}

/** Props for {@link PopoverOptionRow}. */
interface PopoverOptionRowProps {
  /** The option to render. */
  option: PopoverOption;
  /** DOM id of the row, the target of the owner's `aria-activedescendant`. */
  domId: string;
  /** Whether the keyboard highlight is on this row. */
  active: boolean;
  /** Point the highlight here (pointer hover). */
  onActivate: () => void;
  /** Run the option (pointer click). */
  onChoose: () => void;
}

/** Row chrome: the radius and padding of a menu row (`docs/design-system.md`). */
const baseClasses = 'flex flex-col gap-px rounded-sm px-2 py-1.5 select-none';

/** A `Popover` option row. Internal to `Popover`; not exported from the barrel. */
const PopoverOptionRow: React.FC<PopoverOptionRowProps> = ({
  option,
  domId,
  active,
  onActivate,
  onChoose,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const disabled = option.disabledReason !== undefined;
  const labelId = `${domId}-label`;
  const metaId = `${domId}-meta`;
  const reasonId = `${domId}-reason`;

  // Keep the highlighted row in view as the arrows move it. Absent in jsdom.
  useEffect(() => {
    if (active) ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  const stateClasses = disabled
    ? `cursor-default ${active ? 'bg-neutral-100' : ''}`
    : `cursor-pointer ${active ? 'bg-primary-highlight' : 'hover:bg-neutral-100'}`;

  return (
    <div
      ref={ref}
      id={domId}
      role="option"
      aria-selected={option.checked === true}
      aria-disabled={disabled || undefined}
      aria-labelledby={option.meta ? `${labelId} ${metaId}` : labelId}
      aria-describedby={disabled ? reasonId : undefined}
      className={`${baseClasses} ${stateClasses}`}
      // Keep focus (and the caret) in the search field: the click must not move it.
      onMouseDown={(event) => event.preventDefault()}
      onPointerMove={disabled || active ? undefined : onActivate}
      onClick={disabled ? undefined : onChoose}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span
          id={labelId}
          className={`flex min-w-0 flex-1 items-baseline gap-1.5 text-sm wrap-anywhere ${
            disabled ? 'text-neutral-400' : 'text-neutral-900'
          }`}
        >
          {option.checked && (
            <Icon type="check" size="xs" className="shrink-0 self-center text-primary-text" />
          )}
          <span className="min-w-0">{option.label}</span>
        </span>
        {option.meta && (
          <span
            id={metaId}
            className={`min-w-0 text-right text-xs text-neutral-600 wrap-anywhere ${
              option.metaMono ? 'font-mono' : ''
            }`}
          >
            {option.meta}
          </span>
        )}
      </span>
      {disabled && (
        <span id={reasonId} className="text-xs text-neutral-600">
          {option.disabledReason}
        </span>
      )}
    </div>
  );
};

export default PopoverOptionRow;
