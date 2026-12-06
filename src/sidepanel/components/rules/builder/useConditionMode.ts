/**
 * @module sidepanel/components/rules/builder/useConditionMode
 * @description Which editor the Condition section shows, expression blocks or text, and the
 * hand-offs between them.
 *
 * @remarks
 * - The mode lives in the tab's draft store (`RuleDrafts.modeOf`), so it survives the rung
 *   unmounting.
 * - Both editors edit the one source text, so switching never touches the text. What crosses
 *   over is a selection: an island's **Edit as text** and a lint finding's location both land
 *   in the text editor with their span selected, switching to it first when visual mode is
 *   showing.
 * - Visual mode shows only text that parses. While the text is `invalid`,
 *   {@link ConditionMode.setMode} refuses `visual`; the gate is here, not in the tab strip.
 * - The hook holds, in memory and per draft, the last text that parsed.
 *   {@link ConditionMode.restoreLastParsed} writes it back as one undo entry.
 * - {@link ConditionMode.focus} lands in whichever editor is showing: the text field, or
 *   visual mode's first block.
 *
 * @see docs/rule-builder.md
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { RuleDraftKey, RuleDraftMode, RuleDrafts } from './useRuleDrafts';
import type { RuleSourceState } from './useRuleBuilder';
import { focusBlock } from './sentence/useBlockFocus';

/** Options for {@link useConditionMode}. */
export interface UseConditionModeOptions {
  /** The tab's draft store, which holds the mode. */
  drafts: RuleDrafts;
  /** Which draft this rung edits. */
  draftKey: RuleDraftKey;
  /** Focus the text editor and select `[start, end)`; the suggestions hook's `selectRange`. */
  selectRange: (start: number, end: number) => void;
  /** Replace the text and put the caret at `caret` in the text editor. */
  edit: (next: string, caret: number) => void;
  /** Replace the text with no caret to place; the builder's setter. */
  setSource: (next: string) => void;
  /** The draft text. */
  source: string;
  /** Whether {@link UseConditionModeOptions.source} parses; `invalid` blocks visual mode. */
  state: RuleSourceState;
  /** The text editor's field, which {@link ConditionMode.focus} focuses in text mode. */
  textRef: RefObject<HTMLTextAreaElement | null>;
}

/** What {@link useConditionMode} returns. */
export interface ConditionMode {
  /** The editor showing. */
  mode: RuleDraftMode;
  /** Switch editors. The text is untouched. */
  setMode: (mode: RuleDraftMode) => void;
  /** Whether Visual can be shown: the text parses, or there is none yet. */
  visualAvailable: boolean;
  /** The last text of this draft that parsed, while the text does not and it differs; else `null`. */
  lastParsed: string | null;
  /** Write {@link ConditionMode.lastParsed} back as one undo entry. */
  restoreLastParsed: () => void;
  /** Show the text editor with `[start, end)` selected. */
  selectInText: (start: number, end: number) => void;
  /** A whole-text edit (a lint fix): the caret is placed only where there is a text editor. */
  edit: (next: string, caret: number) => void;
  /**
   * Focus the editor showing: the text field, or visual mode's first block, else
   * its first control (an empty group's **Add condition**, an island's **Edit as text**).
   */
  focus: () => void;
  /** Visual mode's editor container, which {@link ConditionMode.focus} looks in. */
  visualRef: RefObject<HTMLDivElement | null>;
}

/**
 * Drive the Condition section's editor mode.
 *
 * @param options - See {@link UseConditionModeOptions}.
 */
export function useConditionMode({
  drafts,
  draftKey,
  selectRange,
  edit: editText,
  setSource,
  source,
  state,
  textRef,
}: UseConditionModeOptions): ConditionMode {
  const mode = drafts.modeOf(draftKey);
  // A selection asked for from visual mode, applied once the text editor is mounted.
  const pending = useRef<readonly [number, number] | null>(null);

  const visualAvailable = state !== 'invalid';
  const setMode = useCallback(
    (next: RuleDraftMode) => {
      if (next === 'visual' && !visualAvailable) return;
      drafts.setMode(draftKey, next);
    },
    [drafts, draftKey, visualAvailable],
  );

  // The last text that parsed, per draft, in memory only. Adjusted during render
  // (not an effect) so the render that finds the text broken already has it.
  const [parsed, setParsed] = useState<{ key: RuleDraftKey; text: string } | null>(null);
  if (state === 'valid' && (parsed?.key !== draftKey || parsed.text !== source)) {
    setParsed({ key: draftKey, text: source });
  }
  const lastParsed =
    state === 'invalid' && parsed?.key === draftKey && parsed.text !== source ? parsed.text : null;
  const restoreLastParsed = useCallback(() => {
    if (lastParsed === null) return;
    setSource(lastParsed);
    textRef.current?.focus();
  }, [lastParsed, setSource, textRef]);

  useEffect(() => {
    const range = pending.current;
    if (mode !== 'text' || !range) return;
    pending.current = null;
    selectRange(range[0], range[1]);
  }, [mode, selectRange]);

  const selectInText = useCallback(
    (start: number, end: number) => {
      if (mode === 'text') {
        selectRange(start, end);
        return;
      }
      pending.current = [start, end];
      setMode('text');
    },
    [mode, selectRange, setMode],
  );

  const edit = useCallback(
    (next: string, caret: number) => (mode === 'text' ? editText(next, caret) : setSource(next)),
    [editText, mode, setSource],
  );

  const visualRef = useRef<HTMLDivElement>(null);
  const focus = useCallback(() => {
    if (mode === 'text') textRef.current?.focus();
    // The root path names no block, so focusBlock lands on the first block, else the first control.
    else if (visualRef.current) focusBlock(visualRef.current, []);
  }, [mode, textRef]);

  return useMemo(
    () => ({
      mode,
      setMode,
      visualAvailable,
      lastParsed,
      restoreLastParsed,
      selectInText,
      edit,
      focus,
      visualRef,
    }),
    [mode, setMode, visualAvailable, lastParsed, restoreLastParsed, selectInText, edit, focus],
  );
}
