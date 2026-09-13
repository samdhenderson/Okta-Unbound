/**
 * @module sidepanel/components/users/ProfileDisplayDragGhost
 * @description The label that follows the pointer while an attribute or a
 * section is being dragged in customize mode.
 *
 * It follows the pointer 12px clear of the cursor via a `transform`, not
 * `left`/`top`, so the follow is a composited move. It stays translucent so the
 * drop indicator underneath — which answers "where will this land" — stays
 * readable, and `aria-hidden` because the live region already says the position.
 *
 * **It portals to `document.body`**: `position: fixed` resolves against the
 * nearest transformed ancestor, and the pane sits inside the shell's view stack,
 * which transforms on every push and pop. It does not use the shell's modal
 * layer, which is reserved for `Modal` overlays.
 *
 * The label is a tenant-authored name; nothing here logs it.
 */
import React from 'react';
import { createPortal } from 'react-dom';

/** Props for {@link ProfileDisplayDragGhost}. */
export interface ProfileDisplayDragGhostProps {
  /** What is being dragged — an attribute's label or a category's name. */
  label: string;
  /** Client X of the pointer. */
  x: number;
  /** Client Y of the pointer. */
  y: number;
  /** Drop the follow transition when the admin has asked for reduced motion. */
  reducedMotion?: boolean;
}

/**
 * A translucent follower carrying the dragged thing's name.
 *
 * @example
 * ```tsx
 * {editor.drag && editor.ghost && (
 *   <ProfileDisplayDragGhost label={editor.drag.label} {...editor.ghost} />
 * )}
 * ```
 */
const ProfileDisplayDragGhost: React.FC<ProfileDisplayDragGhostProps> = ({
  label,
  x,
  y,
  reducedMotion = false,
}) => {
  const ghost = (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed top-0 left-0 z-50 rounded-md border border-neutral-200 bg-white px-(--sp-row-x) py-1 text-xs font-medium text-neutral-900 opacity-[0.68] shadow-md ${
        reducedMotion ? '' : 'transition-transform duration-(--dur-press) ease-(--ease-press)'
      }`}
      // 12px clear of the cursor, vertically centred on it.
      style={{ transform: `translate3d(${x + 12}px, ${y}px, 0) translateY(-50%)` }}
    >
      {label}
    </div>
  );
  return createPortal(ghost, document.body);
};

export default ProfileDisplayDragGhost;
