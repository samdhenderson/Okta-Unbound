/**
 * @module sidepanel/components/shared/WorkingSetPinButton
 * @description The pin that keeps an entity on the Home tab — icon only, in the
 * bottom-right corner of {@link PageHeader}.
 *
 * Its accessible name names the destination (*Pin to Home*, never bare *Pin*),
 * because `ContextBar`'s **Pin** is a different control meaning "freeze the panel
 * on the detected Okta page".
 *
 * A toggle, so it reports `aria-pressed` rather than swapping between two buttons.
 */
import React from 'react';
import Icon from './Icon';
import IconButton from './IconButton';

/** Props for {@link WorkingSetPinButton}. */
export interface WorkingSetPinButtonProps {
  /** Whether the entity is currently on Home. */
  pinned: boolean;
  /** Toggle it. */
  onToggle: () => void;
  /**
   * Disable while the entity is still resolving. A pin recorded before the name
   * arrives would put a row on Home reading a raw id.
   */
  disabled?: boolean;
}

/**
 * Render the working-set pin toggle.
 *
 * @param props - See {@link WorkingSetPinButtonProps}.
 */
const WorkingSetPinButton: React.FC<WorkingSetPinButtonProps> = ({
  pinned,
  onToggle,
  disabled = false,
}) => (
  <IconButton
    label={pinned ? 'Unpin from Home' : 'Pin to Home'}
    title={pinned ? 'Remove from the Home tab' : 'Keep this on the Home tab'}
    onClick={onToggle}
    active={pinned}
    disabled={disabled}
    variant={pinned ? 'subtle' : 'ghost'}
    size="sm"
  >
    <Icon type="pin" size="sm" />
  </IconButton>
);

export default WorkingSetPinButton;
