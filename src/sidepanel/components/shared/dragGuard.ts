/**
 * @module sidepanel/components/shared/dragGuard
 * @description The one rule every native drag in a row of fields obeys: a drag that starts
 * inside a text field is a text selection, not a move.
 *
 * @remarks
 * - A `draggable` row holding an `Input` would otherwise take the reader's click-and-drag
 *   selection and drag the whole row.
 * - `DragHandle` applies the guard to its own `dragstart`. A caller that makes a whole row
 *   draggable applies `guardDragStart` to the row.
 */
import type React from 'react';

/** Elements whose own pointer drags must never become a move. */
const FIELD_SELECTOR = 'input, textarea, select, [contenteditable="true"]';

/**
 * Whether a drag began inside a form field.
 *
 * @param target - The `dragstart` event's target. A text node (dragging a text
 * selection) is resolved to its parent element.
 * @returns `true` when the target is, or sits inside, an input, textarea,
 * select or editable region.
 */
export function isDragFromField(target: EventTarget | null): boolean {
  if (!target || typeof (target as Node).nodeType !== 'number') return false;
  const node = target as Node;
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return Boolean(element?.closest(FIELD_SELECTOR));
}

/**
 * Wrap a `dragstart` handler so a drag from inside a field is cancelled and the
 * handler never runs.
 *
 * @param handler - The caller's own `dragstart` handler, if any.
 * @returns A handler to put on the draggable element.
 */
export function guardDragStart<E extends Element>(
  handler?: (event: React.DragEvent<E>) => void,
): (event: React.DragEvent<E>) => void {
  return (event) => {
    if (isDragFromField(event.target)) {
      event.preventDefault();
      return;
    }
    handler?.(event);
  };
}
