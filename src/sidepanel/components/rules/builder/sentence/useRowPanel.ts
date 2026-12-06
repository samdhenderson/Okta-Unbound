/**
 * @module sidepanel/components/rules/builder/sentence/useRowPanel
 * @description Holds the one picker or menu a row has open, below the row: its ⋯ menu, a
 * value's picker, a step's picker, a function's arguments, or the add-group search.
 *
 * @remarks
 * - A row has one panel open at a time. Opening one replaces the other.
 * - Escape or a choice hands focus back to whatever opened the panel.
 * - An edit can ask for a picker to open next (`useSentenceEditing`'s `PanelRequest`). The
 *   token at the requested path opens itself ({@link useOpenOnRequest}) once the new text
 *   renders.
 *
 * @see docs/rule-builder.md
 */
import { useCallback, useEffect, useId, useRef, useState, type RefObject } from 'react';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import { useSentence } from './sentenceContext';
import { samePath } from './treePaths';
import type { ValueTarget } from './valueOptions';

/** What a row has open. */
export type RowPanel =
  | { readonly kind: 'menu' }
  | { readonly kind: 'value'; readonly target: ValueTarget }
  | { readonly kind: 'step'; readonly path: NodePath }
  | { readonly kind: 'function'; readonly path: NodePath }
  | { readonly kind: 'groups' };

/** A row's open panel and how to change it. */
export interface RowPanelControl {
  readonly panel: RowPanel | null;
  /** The open panel's element id, for its trigger's `aria-controls`. */
  readonly id: string;
  /** What opened it; focus returns here. */
  readonly trigger: RefObject<HTMLElement | null>;
  /** Open a panel, opened from `from`. */
  open: (panel: RowPanel, from: HTMLElement | null) => void;
  /** Close whatever is open. */
  close: () => void;
}

/**
 * Hold a row's open panel.
 *
 * @returns The control.
 */
export function useRowPanel(): RowPanelControl {
  const [panel, setPanel] = useState<RowPanel | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const open = useCallback((next: RowPanel, from: HTMLElement | null) => {
    trigger.current = from;
    setPanel(next);
  }, []);
  const close = useCallback(() => setPanel(null), []);
  const id = `${useId()}-panel`;
  return { panel, id, trigger, open, close };
}

/**
 * Open a token's picker when the last edit asked for it.
 *
 * @param kind - The picker kind the token opens.
 * @param path - The token's value or step path.
 * @param openIt - Open it.
 */
export function useOpenOnRequest(kind: 'value' | 'step', path: NodePath, openIt: () => void): void {
  const { editing } = useSentence();
  const request = editing.panel;
  const { clearPanel } = editing;
  const latest = useRef(openIt);
  useEffect(() => {
    latest.current = openIt;
  });
  const asked = request?.kind === kind && samePath(request.path, path);
  useEffect(() => {
    if (!asked) return;
    clearPanel();
    latest.current();
  }, [asked, clearPanel]);
}
