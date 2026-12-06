/**
 * @module sidepanel/components/shared/DragHandle
 * @description The ⋮⋮ grip at the start of a reorderable row: a native HTML drag source,
 * nothing more.
 *
 * @remarks
 * - It has no drag-and-drop library, no drop logic and no state. It renders the registry's `grip`
 *   glyph in `neutral-400` with a `grab` cursor, names itself "Drag to move <name>", and forwards
 *   `draggable`, `onDragStart`/`onDragEnd` and `onPointerDown` to the caller. A drag that starts
 *   inside a field never becomes a move ({@link guardDragStart}).
 * - It is a named image (`role="img"`), not a focusable control: a drag has no keyboard form, and
 *   a focus stop that does nothing is a dead end. The keyboard path to the same move is the row's
 *   ⋯ menu ("Move up", "Move down") and its Alt+↑/↓ shortcut. Where a handle must itself be
 *   operable from the keyboard, use `IconButton` the way `users/ProfileDisplayGrip` does.
 */
import React from 'react';
import Icon from './Icon';
import { guardDragStart } from './dragGuard';

/** Props for {@link DragHandle}. */
export interface DragHandleProps {
  /**
   * What the handle moves, such as a condition's summary or a group's mode. Untrusted; rendered
   * as text.
   */
  name: string;
  /** Whether a drag can start here. Defaults to `true`. */
  draggable?: boolean;
  /**
   * Start the move: set `dataTransfer`, mark the row as dragging. Not called for a drag from a
   * field.
   */
  onDragStart?: (event: React.DragEvent<HTMLSpanElement>) => void;
  /** The drag ended, dropped or cancelled. */
  onDragEnd?: (event: React.DragEvent<HTMLSpanElement>) => void;
  /** Pointer-down on the grip, for a caller tracking a pointer gesture of its own. */
  onPointerDown?: (event: React.PointerEvent<HTMLSpanElement>) => void;
}

/**
 * The ⋮⋮ drag grip.
 *
 * @example
 * ```tsx
 * <DragHandle
 *   name="department is Sales"
 *   onDragStart={(event) => {
 *     event.dataTransfer.effectAllowed = 'move';
 *     event.dataTransfer.setData('text/plain', row.id);
 *     beginDrag(row.id);
 *   }}
 *   onDragEnd={endDrag}
 * />
 * ```
 */
const DragHandle: React.FC<DragHandleProps> = ({
  name,
  draggable = true,
  onDragStart,
  onDragEnd,
  onPointerDown,
}) => (
  <span
    role="img"
    aria-label={`Drag to move ${name}`}
    title="Drag to move"
    draggable={draggable}
    onDragStart={guardDragStart(onDragStart)}
    onDragEnd={onDragEnd}
    onPointerDown={onPointerDown}
    className={`inline-flex shrink-0 items-center px-0.5 text-neutral-400 select-none ${
      draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
    }`}
  >
    <Icon type="grip" size="sm" />
  </span>
);

export default DragHandle;
