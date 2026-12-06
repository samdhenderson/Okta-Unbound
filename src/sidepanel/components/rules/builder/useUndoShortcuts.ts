/**
 * @module sidepanel/components/rules/builder/useUndoShortcuts
 * @description The condition editor's undo keys: Cmd/Ctrl+Z undoes, Shift+Cmd/Ctrl+Z and
 * Ctrl+Y redo, anywhere inside the editor (the text area and the visual rows alike),
 * through the draft history ({@link useDraftHistoryControls}).
 *
 * @remarks
 * - The draft history replaces the browser's own undo in the text area. The field is
 *   controlled: every keystroke is written to the draft store and React writes the value
 *   back, and visual edits, lint fixes and accepted suggestions replace the value
 *   wholesale. The browser's stack sees none of those as its own and would undo into a
 *   text the draft never held.
 * - The keys, and the Edit menu's Undo (`beforeinput` `historyUndo`), are taken over, so
 *   both modes undo the same entries.
 * - A field with its own local text, such as the attribute menu's search, keeps the
 *   browser's undo: anything inside an element marked {@link NATIVE_UNDO_ATTRIBUTE} is
 *   left alone.
 * - A row's own control goes when it is used (Delete takes its row) and focus falls to the
 *   page. While the editor is the one on screen (`claimUnfocused`), a key pressed with
 *   nothing focused is the editor's too, so undoing a delete does not first need a click
 *   back into the editor.
 */
import { useEffect, useRef, type RefObject } from 'react';

/** The parts of a native `keydown` the shortcuts read. */
interface KeyDown {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly target: unknown;
  preventDefault: () => void;
}

/** The parts of a native `beforeinput` the shortcuts read. */
interface BeforeInput {
  readonly inputType: string;
  readonly target: unknown;
  preventDefault: () => void;
}

/** Marks a subtree whose fields keep the browser's own undo. */
export const NATIVE_UNDO_ATTRIBUTE = 'data-native-undo';

/** What the shortcuts call. */
export interface UndoShortcutHandlers {
  /** Step back. */
  undo: () => void;
  /** Step forward. */
  redo: () => void;
}

/** Which history step a key press asks for, if any. */
function stepOf(event: KeyDown): 'undo' | 'redo' | null {
  if (event.altKey || !(event.metaKey || event.ctrlKey)) return null;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey) return 'redo';
  return null;
}

/** Whether the event came from a subtree that keeps the browser's undo. */
function keepsNativeUndo(event: KeyDown | BeforeInput): boolean {
  return (
    event.target instanceof Element && event.target.closest(`[${NATIVE_UNDO_ATTRIBUTE}]`) !== null
  );
}

/**
 * Take over undo and redo inside `container`.
 *
 * @param container - The editor's root element.
 * @param handlers - See {@link UndoShortcutHandlers}.
 * @param claimUnfocused - Whether a key pressed with nothing focused is the editor's:
 *   `true` only while its tab and rung are on screen (tabs stay mounted).
 */
export function useUndoShortcuts(
  container: RefObject<HTMLElement | null>,
  handlers: UndoShortcutHandlers,
  claimUnfocused: boolean,
): void {
  // The listeners are bound once; they read the latest handlers.
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const run = (step: 'undo' | 'redo') =>
      step === 'undo' ? latest.current.undo() : latest.current.redo();
    const onKeyDown = (event: KeyDown) => {
      const step = stepOf(event);
      if (step === null || keepsNativeUndo(event)) return;
      // Preventing the key also stops the browser's `historyUndo` input that follows it.
      event.preventDefault();
      run(step);
    };
    // The Edit menu's Undo reaches a field with no key press.
    const onBeforeInput = (event: BeforeInput) => {
      const step =
        event.inputType === 'historyUndo'
          ? 'undo'
          : event.inputType === 'historyRedo'
            ? 'redo'
            : null;
      if (step === null || keepsNativeUndo(event)) return;
      event.preventDefault();
      run(step);
    };
    // With nothing focused the key's target is the body, outside `root`, so the two
    // listeners never both see one press.
    const page = root.ownerDocument;
    const onPageKeyDown = (event: KeyDown) => {
      if (event.target === page.body) onKeyDown(event);
    };
    root.addEventListener('keydown', onKeyDown);
    root.addEventListener('beforeinput', onBeforeInput);
    if (claimUnfocused) page.addEventListener('keydown', onPageKeyDown);
    return () => {
      root.removeEventListener('keydown', onKeyDown);
      root.removeEventListener('beforeinput', onBeforeInput);
      page.removeEventListener('keydown', onPageKeyDown);
    };
  }, [container, claimUnfocused]);
}
