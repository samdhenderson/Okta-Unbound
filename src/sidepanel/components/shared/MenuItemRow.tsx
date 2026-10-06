/**
 * @module sidepanel/components/shared/MenuItemRow
 * @description One row of a `Menu`: the label on the left, a hint on the right
 * ("Alt ↑", "Del", "adds lower case"), and — for a disabled item — the reason
 * underneath.
 *
 * The row is a `<div role="menuitem">` with `tabIndex={-1}`, the WAI-ARIA menu
 * pattern: the menu moves real focus between its items itself, so an item is a
 * focus target rather than a free-standing control. `Button` (centred, its own
 * type scale) and `ListRow` (a bordered card) both carry chrome a menu row does
 * not have, and neither speaks `menuitemcheckbox`/`aria-checked` or keeps a
 * disabled item focusable-but-inert; growing either for this would bend a
 * primitive for one consumer. The launchpad's rows are `ListRow`s because they
 * are cards; these are lines.
 */
import React from 'react';
import Icon from './Icon';

/** One action in a {@link MenuEntry} list. */
export interface MenuItem {
  /** Discriminant. Omit — an entry without `kind` is an item. */
  kind?: 'item';
  /** Stable key, unique within the menu. Never rendered. */
  id: string;
  /** What the item does. Rendered as React text. */
  label: string;
  /** A short note on the right edge — a shortcut ("Alt ↑") or a consequence ("adds lower case"). */
  hint?: string;
  /** `danger` for a destructive verb (Delete). Status vocabulary: never `error`. */
  tone?: 'danger';
  /**
   * Makes the item a `menuitemcheckbox` showing a ✓ when `true` — a toggle such
   * as "Ignore case". Omit on an ordinary action.
   */
  checked?: boolean;
  /**
   * Makes the item unavailable and says why, underneath its label ("Already
   * first"). It stays visible and focusable (the arrow keys land on it) and cannot run.
   */
  disabledReason?: string;
  /** Run the item. The menu closes first. */
  onSelect: () => void;
}

/** A rule between two runs of items. */
export interface MenuDivider {
  /** Discriminant. */
  kind: 'divider';
  /** Stable key, unique within the menu. */
  id: string;
}

/** One entry of a `Menu`: an item or a divider. */
export type MenuEntry = MenuItem | MenuDivider;

/** Props for {@link MenuItemRow}. */
interface MenuItemRowProps {
  /** The item to render. */
  item: MenuItem;
  /** DOM id of the row. */
  domId: string;
  /** Ref callback the menu uses to move focus here. */
  itemRef: (node: HTMLDivElement | null) => void;
  /** Point the menu's focus here (pointer hover). */
  onActivate: () => void;
  /** Run the item (pointer click). */
  onChoose: () => void;
}

/** Text and wash per tone. Focus and hover share one wash, because focus follows the pointer. */
const toneClasses: Record<'default' | 'danger', string> = {
  default: 'text-neutral-900 hover:bg-neutral-100 focus:bg-primary-highlight',
  danger: 'text-danger-text hover:bg-danger-light focus:bg-danger-light',
};

const baseClasses = 'flex flex-col gap-px rounded-sm px-2 py-1.5 select-none outline-none';

/** A `Menu` row. Internal to `Menu`; not exported from the barrel. */
const MenuItemRow: React.FC<MenuItemRowProps> = ({
  item,
  domId,
  itemRef,
  onActivate,
  onChoose,
}) => {
  const disabled = item.disabledReason !== undefined;
  const labelId = `${domId}-label`;
  const reasonId = `${domId}-reason`;
  const hintId = `${domId}-hint`;
  const showHint = Boolean(item.hint) && !disabled;
  const chrome = disabled
    ? 'cursor-default focus:bg-neutral-100'
    : `cursor-pointer ${toneClasses[item.tone ?? 'default']}`;

  return (
    <div
      ref={itemRef}
      id={domId}
      role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={item.checked}
      aria-disabled={disabled || undefined}
      aria-labelledby={labelId}
      aria-describedby={disabled ? reasonId : showHint ? hintId : undefined}
      tabIndex={-1}
      className={`${baseClasses} ${chrome}`}
      // A click on a disabled item must not move focus; the arrow keys are how it is reached.
      onMouseDown={disabled ? (event) => event.preventDefault() : undefined}
      onPointerMove={disabled ? undefined : onActivate}
      onClick={disabled ? undefined : onChoose}
    >
      <span className="flex items-baseline justify-between gap-3">
        <span
          id={labelId}
          className={`flex min-w-0 items-baseline gap-1.5 text-sm ${disabled ? 'text-neutral-400' : ''}`}
        >
          {item.checked !== undefined && (
            <Icon
              type="check"
              size="xs"
              className={`shrink-0 self-center ${item.checked ? '' : 'invisible'}`}
            />
          )}
          <span className="min-w-0 wrap-anywhere">{item.label}</span>
        </span>
        {showHint && (
          <span
            id={hintId}
            className={`shrink-0 text-xs ${item.tone === 'danger' ? '' : 'text-neutral-600'}`}
          >
            {item.hint}
          </span>
        )}
      </span>
      {disabled && (
        <span id={reasonId} className="text-xs text-neutral-600">
          {item.disabledReason}
        </span>
      )}
    </div>
  );
};

export default MenuItemRow;
