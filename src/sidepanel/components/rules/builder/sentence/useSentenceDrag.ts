/**
 * @module sidepanel/components/rules/builder/sentence/useSentenceDrag
 * @description Drag-and-drop for sentence rows, on native HTML5 drag events.
 *
 * @remarks
 * - A row is dragged by its ⋮⋮ handle. While it is dragged, it shows at 40% opacity.
 * - Over a row, a 2px primary line shows before or after it, by which half of the row the
 *   pointer is over.
 * - Over a group's header, the top half drops before the group and the bottom half into it,
 *   first. Over the root's header, the drop goes into it. Over "+ Add condition", the row
 *   drops at the end of that group.
 * - The drop runs the lens's `relocateRow`, the same move the menu's verbs run. A drop the
 *   text cannot take (a group into itself: `into-itself`) is refused like any other edit, and
 *   nothing changes.
 * - Every row has a keyboard equivalent: Alt+Up/Down and the ⋯ menu.
 *
 * @see docs/rule-builder.md
 */
import { useCallback, useMemo, useState, type DragEvent } from 'react';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import { pathKey } from './treePaths';

/** Where a drop lands, relative to the thing under the pointer. */
export type DropWhere = 'before' | 'after' | 'into' | 'end';

/** What is under the pointer. */
export type DropSpot =
  | {
      /** A row: drop before or after it in its group. */
      readonly kind: 'row';
      readonly path: NodePath;
      readonly group: NodePath;
      readonly index: number;
    }
  | {
      /** A group's header: before the group, or into it first. */
      readonly kind: 'head';
      readonly path: NodePath;
      /** The group holding it, and its index there; absent for the root. */
      readonly parent?: { readonly group: NodePath; readonly index: number };
    }
  | {
      /** "+ Add condition": at the end of the group. */
      readonly kind: 'add';
      readonly path: NodePath;
      readonly count: number;
    };

/** A line drawn on a row while something is dragged over it. */
export type DropLine = 'before' | 'after' | null;

/** What {@link useSentenceDrag} returns. */
export interface SentenceDrag {
  /** The row being dragged. */
  readonly dragging: NodePath | null;
  /** The line to draw on the spot with this key. */
  lineAt: (key: string) => DropLine;
  /** A row handle's drag events. */
  start: (path: NodePath) => (event: DragEvent<HTMLElement>) => void;
  /** End a drag without a drop. */
  end: () => void;
  /** A drop spot's events. */
  over: (spot: DropSpot) => {
    onDragOver: (event: DragEvent<HTMLElement>) => void;
    onDrop: (event: DragEvent<HTMLElement>) => void;
  };
}

/**
 * A spot's key for {@link SentenceDrag.lineAt}: the row's path, with `:head`
 * for a group's header and `:add` for its "+ Add condition".
 *
 * @param spot - The spot.
 * @returns The key.
 */
export function spotKey(spot: DropSpot): string {
  const suffix = spot.kind === 'add' ? ':add' : spot.kind === 'head' ? ':head' : '';
  return `${pathKey(spot.path)}${suffix}`;
}

/** Where a drop at a spot puts the row: a group and a position among its rows. */
function destination(spot: DropSpot, where: DropWhere): { group: NodePath; index: number } | null {
  switch (spot.kind) {
    case 'row':
      return { group: spot.group, index: spot.index + (where === 'after' ? 1 : 0) };
    case 'head':
      if (where === 'into') return { group: spot.path, index: 0 };
      return spot.parent ? { group: spot.parent.group, index: spot.parent.index } : null;
    case 'add':
      return { group: spot.path, index: spot.count };
  }
}

/** Which part of a spot the pointer is over. */
function whereOver(spot: DropSpot, event: DragEvent<HTMLElement>): DropWhere {
  if (spot.kind === 'add') return 'end';
  if (spot.kind === 'head' && !spot.parent) return 'into';
  const rect = event.currentTarget.getBoundingClientRect();
  const top = event.clientY < rect.top + rect.height / 2;
  if (spot.kind === 'head') return top ? 'before' : 'into';
  return top ? 'before' : 'after';
}

/**
 * Track a row drag.
 *
 * @param relocate - Move the dragged row into a group at a position.
 * @returns The drag state and its event handlers.
 */
export function useSentenceDrag(
  relocate: (row: NodePath, group: NodePath, index: number) => void,
): SentenceDrag {
  const [dragging, setDragging] = useState<NodePath | null>(null);
  const [drop, setDrop] = useState<{ key: string; where: DropWhere } | null>(null);

  const end = useCallback(() => {
    setDragging(null);
    setDrop(null);
  }, []);
  const start = useCallback(
    (path: NodePath) => (event: DragEvent<HTMLElement>) => {
      event.stopPropagation();
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', pathKey(path));
      setDragging(path);
    },
    [],
  );
  const over = useCallback(
    (spot: DropSpot) => ({
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!dragging) return;
        event.preventDefault();
        event.stopPropagation();
        const where = whereOver(spot, event);
        const key = spotKey(spot);
        if (drop?.key !== key || drop.where !== where) setDrop({ key, where });
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (!dragging) return;
        event.preventDefault();
        event.stopPropagation();
        const to = destination(spot, whereOver(spot, event));
        end();
        if (to) relocate(dragging, to.group, to.index);
      },
    }),
    [dragging, drop, end, relocate],
  );
  const lineAt = useCallback(
    (key: string): DropLine => {
      if (!drop || drop.key !== key) return null;
      return drop.where === 'before' || drop.where === 'end' ? 'before' : 'after';
    },
    [drop],
  );

  return useMemo(
    () => ({ dragging, lineAt, start, end, over }),
    [dragging, lineAt, start, end, over],
  );
}
