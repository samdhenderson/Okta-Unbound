/**
 * @module sidepanel/components/rules/builder/useExpressionSuggestions
 * @description The condition editor's completions: which suggestions the caret is at, whether
 * the list is showing, which row is active, and the keys that drive it.
 *
 * @remarks
 * - What to offer is {@link suggestAt}'s, a pure function of the text and the caret. This hook
 *   owns the parts that need a DOM: the caret, focus and keys.
 * - The org's profile schema comes from the rung ({@link useBuilderSchema}). Until it loads, or
 *   when it cannot, `user.` completes against Okta's base attributes.
 * - Focus never leaves the field. The active row is pointed at with `aria-activedescendant`.
 *   No row is active until ArrowDown or ArrowUp picks one, so Enter in a multi-line editor
 *   still breaks the line until the reader has chosen a row.
 * - Accepting turns the row into a {@link TextPatch} and writes the result through the
 *   builder's own source setter, so the draft store sees it like any keystroke.
 * - The same field handle serves the rest of the rung. {@link ExpressionSuggestions.selectRange}
 *   selects a span (a lint finding's location). {@link ExpressionSuggestions.edit} writes a
 *   whole-text edit (a lint fix) and lands the caret after it.
 *
 * @see docs/rule-builder.md
 */
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { OktaUserProfileSchema } from '../../../../shared/schemas/okta';
import { GROUP_RULE_DIALECT } from '../../../../shared/rules/dialect/groupRule';
import { applyPatches } from '../../../../shared/rules/builder/patch';
import {
  attributesFromSchema,
  suggestAt,
  type Suggestion,
} from '../../../../shared/rules/builder/suggest';
import type { InputComboboxProps } from '../../shared';

/** Options for {@link useExpressionSuggestions}. */
export interface UseExpressionSuggestionsOptions {
  /** The editor text. */
  source: string;
  /** Replace the editor text; the builder's draft-writing setter. */
  setSource: (next: string) => void;
  /**
   * Write a keystroke typed into the field; the draft history's folding setter, so
   * typing is one undo entry per run. Omitted: `setSource`. Accepted rows and
   * {@link ExpressionSuggestions.edit} always go through `setSource`.
   */
  typeSource?: (next: string) => void;
  /** The org's profile schema, or `null` while it has not loaded ({@link useBuilderSchema}). */
  schema: OktaUserProfileSchema | null;
}

/** The props {@link useExpressionSuggestions} hands the shared `Textarea`. */
export interface SuggestionFieldProps {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  combobox: InputComboboxProps;
  onChange: (next: string) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onSelect: () => void;
  onFocus: () => void;
  onBlur: () => void;
}

/** The list model {@link useExpressionSuggestions} hands `SuggestionList`. */
export interface SuggestionListModel {
  /** The listbox's `id`, which the field's `aria-controls` names. */
  id: string;
  /** Whether the list is showing. */
  expanded: boolean;
  /** The suggestions at the caret; empty when there are none. */
  items: readonly Suggestion[];
  /** Index of the active row; `-1` when none is. */
  activeIndex: number;
  /** The `id` of the row at `index`. */
  optionId: (index: number) => string;
  /** Accept the row at `index`. */
  accept: (index: number) => void;
}

/** What {@link useExpressionSuggestions} returns. */
export interface ExpressionSuggestions {
  field: SuggestionFieldProps;
  list: SuggestionListModel;
  /** Focus the field and select `[start, end)`, with the list closed. */
  selectRange: (start: number, end: number) => void;
  /** Replace the text, then focus the field with the caret at `caret`. */
  edit: (next: string, caret: number) => void;
}

/**
 * Drive the condition editor's suggestions.
 *
 * @param options - See {@link UseExpressionSuggestionsOptions}.
 */
export function useExpressionSuggestions({
  source,
  setSource,
  typeSource = setSource,
  schema,
}: UseExpressionSuggestionsOptions): ExpressionSuggestions {
  const listboxId = `${useId()}-suggestions`;
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [caret, setCaret] = useState(source.length);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  // The caret an accepted row asked for, applied once the new text has landed.
  const pendingCaret = useRef<number | null>(null);

  const attributes = useMemo(() => attributesFromSchema(schema), [schema]);

  const result = useMemo(
    () => suggestAt(source, caret, { attributes, functions: GROUP_RULE_DIALECT.functions }),
    [source, caret, attributes],
  );
  const items = result?.items ?? [];
  const expanded = isOpen && items.length > 0;
  const active = expanded && activeIndex < items.length ? activeIndex : -1;
  const optionId = useCallback((index: number) => `${listboxId}-${index}`, [listboxId]);

  const syncCaret = useCallback(() => {
    setCaret(textareaRef.current?.selectionStart ?? source.length);
  }, [source.length]);

  useEffect(() => {
    const at = pendingCaret.current;
    const field = textareaRef.current;
    if (at === null || !field) return;
    pendingCaret.current = null;
    field.focus();
    field.setSelectionRange(at, at);
    setCaret(at);
  }, [source]);

  const accept = useCallback(
    (index: number) => {
      const item = result?.items[index];
      if (!result || !item) return;
      const { start, end } = result.replace;
      const patched = applyPatches(source, [{ start, end, text: item.insertText }]);
      if (!patched.ok) return;
      pendingCaret.current = start + (item.caretOffset ?? item.insertText.length);
      setIsOpen(false);
      setActiveIndex(-1);
      setSource(patched.text);
    },
    [result, setSource, source],
  );

  const selectRange = useCallback((start: number, end: number) => {
    const field = textareaRef.current;
    if (!field) return;
    // Focusing opens the list; closing it after keeps a located span unobstructed.
    field.focus();
    field.setSelectionRange(start, end);
    setCaret(start);
    setIsOpen(false);
    setActiveIndex(-1);
  }, []);

  const edit = useCallback(
    (next: string, at: number) => {
      pendingCaret.current = at;
      setIsOpen(false);
      setActiveIndex(-1);
      setSource(next);
    },
    [setSource],
  );

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!expanded) return;
    const last = items.length - 1;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex(active >= last ? 0 : active + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex(active <= 0 ? last : active - 1);
        break;
      case 'Enter':
      case 'Tab':
        // Only a chosen row is accepted; otherwise the key does what it always does.
        if (active === -1) return;
        event.preventDefault();
        accept(active);
        break;
      case 'Escape':
        // Stopped here so the first Escape closes the list, not whatever is behind it.
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        setActiveIndex(-1);
        break;
      default:
        break;
    }
  };

  const onChange = (next: string) => {
    typeSource(next);
    setIsOpen(true);
    setActiveIndex(-1);
    // The DOM caret is already where the reader left it when the change fires.
    syncCaret();
  };

  return {
    field: {
      textareaRef,
      combobox: {
        expanded,
        listboxId,
        activeOptionId: active === -1 ? undefined : optionId(active),
      },
      onChange,
      onKeyDown,
      onSelect: syncCaret,
      onFocus: () => setIsOpen(true),
      onBlur: () => setIsOpen(false),
    },
    list: { id: listboxId, expanded, items, activeIndex: active, optionId, accept },
    selectRange,
    edit,
  };
}
