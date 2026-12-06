/**
 * @module sidepanel/components/rules/builder/sentence/useFocusedView
 * @description The sentence editor's focused view: a group folded past the indent limit,
 * opened on its own at full width, with a breadcrumb back out.
 *
 * @remarks
 * - The view holds the group it opened, not only a path. After an edit it stays open only when
 *   the edit acted inside the group (or swapped its own connective) and its focus target is
 *   still inside it.
 * - Any other change, such as deleting, unwrapping or moving the group, or new text from
 *   elsewhere, returns to the whole expression. So the view never shows a different group
 *   under the old path, and never shows the whole expression in its place unasked.
 * - Switching views unmounts the control that had focus, so focus is placed explicitly.
 *   Opening a group focuses the breadcrumb's current crumb. Going back out focuses the block
 *   that was in view, or its nearest rendered ancestor.
 *
 * @see docs/rule-builder.md
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { findGroup } from '../../../../../shared/rules/builder/sentence/editKit';
import type { Sentence } from '../../../../../shared/rules/builder/sentence/types';
import { nodeAt } from '../../../../../shared/rules/builder/tree/navigate';
import type { NodePath, TreeNode } from '../../../../../shared/rules/builder/tree/types';
import { isWithin, samePath } from './treePaths';
import { focusBlock } from './useBlockFocus';
import type { SentenceEditing } from './useSentenceEditing';

/** The selector for the breadcrumb's current crumb, the focus target on opening. */
export const CURRENT_CRUMB_SELECTOR = '[aria-current="location"]';

/** The group in view, as it read when last seen. */
interface OpenView {
  readonly path: NodePath;
  readonly text: string;
  readonly children: readonly string[];
}

/** Where focus goes once a view switch commits. */
type ViewFocus = { readonly to: 'crumb' } | { readonly to: 'block'; readonly path: NodePath };

/** A node's text as written. */
function textOf(tree: TreeNode, source: string, path: NodePath): string {
  const node = nodeAt(tree, path);
  return node ? source.slice(node.inner[0], node.inner[1]) : '';
}

/** The group at `path` as a view, or `null` when no group that sits in another is there. */
function viewAt(
  tree: TreeNode,
  sentence: Sentence,
  source: string,
  path: NodePath,
): OpenView | null {
  if (path.length === 0) return null;
  const group = findGroup(sentence, path);
  if (!group?.parent) return null;
  return {
    path,
    text: textOf(tree, source, path),
    children: group.item.children.map((child) => textOf(tree, source, child.path)),
  };
}

/** The focused view's state and its two moves. */
export interface FocusedView {
  /** The group in view, or `null` for the whole expression. */
  readonly focused: NodePath | null;
  /** Open a collapsed group as the view. */
  open: (path: NodePath) => void;
  /** Go back out to an enclosing group, or to the whole expression with `null`. */
  back: (path: NodePath | null) => void;
}

/**
 * Track the editor's focused view.
 *
 * @param editing - The editor's state.
 * @param root - The editor's container, which focus is placed within.
 * @returns The view.
 */
export function useFocusedView(
  editing: Pick<SentenceEditing, 'tree' | 'sentence' | 'source' | 'editedPath' | 'focusTarget'>,
  root: RefObject<HTMLElement | null>,
): FocusedView {
  const { tree, sentence, source, editedPath, focusTarget } = editing;
  const [view, setView] = useState<OpenView | null>(null);
  const [viewFocus, setViewFocus] = useState<ViewFocus | null>(null);

  // Reconcile the view with the current text before anything renders from it.
  if (view) {
    const now = viewAt(tree, sentence, source, view.path);
    if (!now) {
      setView(null);
      if (!focusTarget) setViewFocus({ to: 'block', path: view.path });
    } else if (now.text !== view.text) {
      const inside =
        editedPath !== null &&
        editedPath.length > view.path.length &&
        isWithin(view.path, editedPath);
      const ownConnective =
        samePath(editedPath, view.path) &&
        now.children.length === view.children.length &&
        now.children.every((child, index) => child === view.children[index]);
      const targetInside = focusTarget === null || isWithin(view.path, focusTarget);
      if ((inside || ownConnective) && targetInside) {
        setView(now);
      } else {
        setView(null);
        if (!focusTarget) setViewFocus({ to: 'block', path: view.path });
      }
    }
  }

  // Each request is placed once; a ref marks it done without another render.
  const placed = useRef<ViewFocus | null>(null);
  useEffect(() => {
    if (!viewFocus || placed.current === viewFocus || !root.current) return;
    placed.current = viewFocus;
    if (viewFocus.to === 'block') {
      focusBlock(root.current, viewFocus.path);
      return;
    }
    const crumb = root.current.querySelector(CURRENT_CRUMB_SELECTOR);
    if (crumb instanceof HTMLElement) crumb.focus();
  }, [viewFocus, root]);

  const open = useCallback(
    (path: NodePath) => {
      const next = viewAt(tree, sentence, source, path);
      if (!next) return;
      setView(next);
      setViewFocus({ to: 'crumb' });
    },
    [tree, sentence, source],
  );
  const back = useCallback(
    (path: NodePath | null) => {
      if (!view) return;
      setView(path ? viewAt(tree, sentence, source, path) : null);
      setViewFocus({ to: 'block', path: view.path });
    },
    [tree, sentence, source, view],
  );

  return { focused: view?.path ?? null, open, back };
}
