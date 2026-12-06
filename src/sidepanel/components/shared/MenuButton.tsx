/**
 * @module sidepanel/components/shared/MenuButton
 * @description The ⋯ trigger for a {@link module:sidepanel/components/shared/Menu}: an
 * `IconButton` with the registry's `more` glyph and the menu-button ARIA (`aria-haspopup="menu"`,
 * `aria-expanded`, `aria-controls`) already wired.
 *
 * @remarks
 * - It owns no state. The caller holds `open`, renders the `Menu` wherever the layout wants it
 *   (below the row, not beside the button), and passes the same `buttonRef` to the menu's
 *   `returnFocusTo`.
 *
 * @see docs/components.md
 */
import React from 'react';
import Icon from './Icon';
import IconButton, { type IconButtonSize } from './IconButton';

/** Props for {@link MenuButton}. */
export interface MenuButtonProps {
  /** Accessible name; say what the actions are for: "More actions for “department is Sales”". */
  label: string;
  /** Whether the menu is open; reflected as `aria-expanded`. */
  open: boolean;
  /** Called with the next open state: a click toggles, ↓/↑ opens. */
  onOpenChange: (open: boolean) => void;
  /** The menu's DOM id; reflected as `aria-controls` while it is open. */
  menuId: string;
  /** Ref to the button; pass the same ref to the menu's `returnFocusTo`. */
  buttonRef: React.Ref<HTMLButtonElement>;
  /** Padding scale. Defaults to `sm`, the row-end size. */
  size?: IconButtonSize;
}

/**
 * The ⋯ button that opens a `Menu`.
 *
 * @example
 * ```tsx
 * <MenuButton label="More actions" open={open} onOpenChange={setOpen}
 *   menuId={menuId} buttonRef={trigger} />
 * ```
 */
const MenuButton: React.FC<MenuButtonProps> = ({
  label,
  open,
  onOpenChange,
  menuId,
  buttonRef,
  size = 'sm',
}) => (
  <IconButton
    label={label}
    variant="ghost"
    size={size}
    hasPopup="menu"
    expanded={open}
    // Only while open: the menu renders nothing when closed, and an
    // `aria-controls` must point at an element that exists.
    controls={open ? menuId : undefined}
    buttonRef={buttonRef}
    onClick={() => onOpenChange(!open)}
    onKeyDown={(event) => {
      if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
      event.preventDefault();
      onOpenChange(true);
    }}
  >
    <Icon type="more" size="sm" />
  </IconButton>
);

export default MenuButton;
