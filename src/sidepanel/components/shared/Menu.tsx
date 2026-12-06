/**
 * @module sidepanel/components/shared/Menu
 * @description The ⋯ overflow menu: a short list of verbs for one row or group, opening in
 * flow, directly below what it acts on.
 *
 * @remarks
 * - It opens in flow because the side panel's scroller would clip an overlay (the same reason
 *   `Popover` and `SearchDropdown` give). It is 272px wide and never wider than its container,
 *   so it holds in a 360px panel.
 * - It follows the WAI-ARIA menu pattern: `role="menu"` with `menuitem` / `menuitemcheckbox`
 *   items and roving real focus. Focus lands on the first enabled item when it opens, and
 *   ↑/↓ move it (wrapping) across every item, disabled ones included. Home/End jump, and
 *   Enter or Space runs the item.
 * - A disabled item stays focusable and visible so its reason is read (`aria-disabled`, with
 *   the reason via `aria-describedby`). Enter, Space and click do nothing on it.
 * - Escape closes and returns focus to the trigger. A pointer-down outside, or tabbing out,
 *   closes too.
 * - Pair it with {@link module:sidepanel/components/shared/MenuButton}, which owns the
 *   trigger's ARIA. They are separate components because the trigger sits at the end of a row
 *   while the menu sits below the whole row.
 *
 * @see docs/components.md
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import MenuItemRow, { type MenuEntry, type MenuItem } from './MenuItemRow';
import { firstEnabled, navigateList, reachable, settleActive } from './listNavigation';
import { useDismissable } from './useDismissable';
import { useFocusReturn } from './useFocusReturn';

export type { MenuEntry, MenuItem, MenuDivider } from './MenuItemRow';

/** Which edge of its container the menu lines up with. */
export type MenuAlign = 'start' | 'end';

/** Props for {@link Menu}. */
export interface MenuProps {
  /** Whether the menu is showing. Closed, it renders nothing. */
  open: boolean;
  /** Close the menu: Escape, outside pointer-down, tabbing out, or after an item runs. */
  onClose: () => void;
  /** The trigger. Focus returns here on close, and a pointer-down on it does not count as outside. */
  returnFocusTo: React.RefObject<HTMLElement | null>;
  /** Accessible name, e.g. "More actions for “department is Sales”". */
  label: string;
  /** Items and dividers, in order. */
  items: MenuEntry[];
  /** DOM id of the menu; the trigger's `aria-controls`. */
  id?: string;
  /** Edge to align with. Defaults to `end`, under a trailing ⋯ trigger. */
  align?: MenuAlign;
}

const alignClasses: Record<MenuAlign, string> = {
  start: 'mr-auto',
  end: 'ml-auto',
};

/** `w-68` is 272px, the handoff's 270px on the spacing scale. */
const panelClasses =
  'mt-1 flex w-68 max-w-full flex-col gap-px p-1.5 rounded-md border border-neutral-200 ' +
  'bg-white shadow-(--shadow-overlay) focus:outline-none';

/** Narrow a {@link MenuEntry} to an item. */
const isItem = (entry: MenuEntry): entry is MenuItem => entry.kind !== 'divider';

/**
 * The ⋯ overflow menu.
 *
 * @example
 * ```tsx
 * const trigger = useRef<HTMLButtonElement>(null);
 * const menuId = useId();
 * <MenuButton label="More actions" open={open} menuId={menuId} buttonRef={trigger}
 *   onOpenChange={setOpen} />
 * <Menu id={menuId} open={open} onClose={() => setOpen(false)} returnFocusTo={trigger}
 *   label="More actions" items={[
 *     { id: 'up', label: 'Move up', hint: 'Alt ↑', disabledReason: 'Already first', onSelect: moveUp },
 *     { kind: 'divider', id: 'd1' },
 *     { id: 'del', label: 'Delete', hint: 'Del', tone: 'danger', onSelect: remove },
 *   ]} />
 * ```
 */
const Menu: React.FC<MenuProps> = ({
  open,
  onClose,
  returnFocusTo,
  label,
  items,
  id,
  align = 'end',
}) => {
  const baseId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  const flat = items.filter(isItem);
  const disabled = flat.map((item) => item.disabledReason !== undefined);

  const listKey = `${open ? 1 : 0}\u0000${flat.map((item) => item.id).join('\u0000')}`;
  const [active, setActive] = useState(() => firstEnabled(disabled));
  const [seenKey, setSeenKey] = useState(listKey);
  if (seenKey !== listKey) {
    setSeenKey(listKey);
    setActive(firstEnabled(disabled));
  }
  // Arrows land on disabled entries too (they stay focusable); only the start is enabled-first.
  const stops = reachable(disabled);
  const current = settleActive(stops, active);

  const dismiss = useDismissable(open, {
    containerRef: menuRef,
    triggerRef: returnFocusTo,
    onDismiss: onClose,
  });
  useFocusReturn(open, {
    containerRef: menuRef,
    returnTo: returnFocusTo,
    initialFocus: () => (current >= 0 ? itemRefs.current[current] : menuRef.current),
  });

  // Roving focus: real focus follows the active item.
  useEffect(() => {
    if (open && current >= 0) itemRefs.current[current]?.focus();
  }, [open, current]);

  if (!open) return null;

  const choose = (index: number) => {
    const item = flat[index];
    if (!item || item.disabledReason !== undefined) return;
    onClose();
    item.onSelect();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    dismiss.onKeyDown(event);
    if (event.defaultPrevented) return;
    const next = navigateList(stops, current, event.key);
    if (next !== null) {
      event.preventDefault();
      setActive(next);
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && current >= 0) {
      event.preventDefault();
      choose(current);
    }
  };

  // Each item's index among the items alone — dividers take no slot.
  const indexOf = new Map(flat.map((item, at) => [item, at]));
  return (
    <div
      ref={menuRef}
      id={id}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      className={`${panelClasses} ${alignClasses[align]}`}
      onKeyDown={handleKeyDown}
      onBlur={dismiss.onBlur}
    >
      {items.map((entry) => {
        if (!isItem(entry)) {
          return <div key={entry.id} role="separator" className="my-0.5 h-px bg-neutral-200" />;
        }
        const at = indexOf.get(entry) ?? -1;
        return (
          <MenuItemRow
            key={entry.id}
            item={entry}
            domId={`${baseId}-item-${at}`}
            itemRef={(node) => {
              itemRefs.current[at] = node;
            }}
            onActivate={() => setActive(at)}
            onChoose={() => choose(at)}
          />
        );
      })}
    </div>
  );
};

export default Menu;
