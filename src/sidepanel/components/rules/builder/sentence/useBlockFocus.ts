/**
 * @module sidepanel/components/rules/builder/sentence/useBlockFocus
 * @description Moves focus to the row an edit left it on, once the commit that re-rendered it
 * lands. That row is the moved row, a new row, a removed row's neighbour, or the row whose
 * refusal was just dismissed.
 *
 * @remarks
 * - Without it, focus falls to `body` when the focused control unmounts, and a keyboard user
 *   starts over from the top of the panel.
 * - Blocks carry `data-block-path`. A target that is not a rendered block (a slot inside one,
 *   or a block inside a collapsed group) falls back to its nearest rendered ancestor, then to
 *   the first block, then to the first control.
 */
import { useEffect, type RefObject } from 'react';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import { pathKey } from './treePaths';
import type { SentenceEditing } from './useSentenceEditing';

/**
 * Focus the element for `target` under `root`: the block at the path, else its
 * nearest rendered ancestor block, else the first block, else the first button.
 *
 * @param root - The editor's container.
 * @param target - The block's path.
 * @returns Whether focus moved.
 */
export function focusBlock(root: HTMLElement, target: NodePath): boolean {
  for (let length = target.length; length > 0; length--) {
    const el = root.querySelector(`[data-block-path="${pathKey(target.slice(0, length))}"]`);
    if (el instanceof HTMLElement) {
      el.focus();
      return true;
    }
  }
  const fallback = root.querySelector('[data-block-path]') ?? root.querySelector('button');
  if (!(fallback instanceof HTMLElement)) return false;
  fallback.focus();
  return true;
}

/**
 * Apply the editor's focus target after each edit.
 *
 * @param root - The editor's container.
 * @param editing - The editor's state, whose focus target is consumed here.
 */
export function useBlockFocus(
  root: RefObject<HTMLElement | null>,
  editing: Pick<SentenceEditing, 'focusTarget' | 'clearFocusTarget'>,
): void {
  const { focusTarget, clearFocusTarget } = editing;
  useEffect(() => {
    if (!focusTarget) return;
    clearFocusTarget();
    if (root.current) focusBlock(root.current, focusTarget);
  }, [focusTarget, clearFocusTarget, root]);
}
