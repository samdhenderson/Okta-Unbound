/**
 * @module sidepanel/components/rules/builder/sentence/useSentenceEditing
 * @description The sentence editor's plumbing. It reads the document as a sentence
 * (`shared/rules/builder/sentence`), runs a lens intent's result, and writes the patched text
 * through the host's setter.
 *
 * @remarks
 * - The draft store sees an edit exactly like a keystroke, and text stays the source of truth.
 *   A value's keystroke goes through the host's `typeSource`, so typing a value is one undo
 *   entry.
 * - A refused intent changes nothing and leaves a {@link SentenceNotice} on the row it was
 *   refused on, worded by `refusalText`. Dismissing it returns focus to that row.
 * - An applied intent sets the status line (`statusText`). A keystroke clears it. After an
 *   edit that moves, adds or removes a row, {@link SentenceEditing.focusTarget} names the row
 *   focus belongs on (`sentenceFocus`).
 * - An edit can ask for a picker to open next ({@link PanelRequest}). Adding a step that takes
 *   an argument opens that step's picker.
 * - A row with no subject yet ({@link PendingRow}) lives here, not in the text, because Okta's
 *   expression language has no empty value to write one with.
 * - The notice, status line, focus target, picker request and pending row are each pinned to
 *   the text they were raised against. Any later change to the text, from either editor,
 *   retires them without an effect.
 *
 * @see docs/rule-builder.md
 */
import { useCallback, useMemo, useState } from 'react';
import type { Surface } from '../../../../../shared/rules/dialect/catalog';
import { createDoc, type RuleDoc } from '../../../../../shared/rules/builder/document';
import { applyPatches } from '../../../../../shared/rules/builder/patch';
import type {
  SentenceContext,
  SentenceEditResult,
} from '../../../../../shared/rules/builder/sentence/editKit';
import { projectSentence } from '../../../../../shared/rules/builder/sentence/project';
import type {
  OperatorId,
  Sentence,
  SentenceLookup,
} from '../../../../../shared/rules/builder/sentence/types';
import { projectTree } from '../../../../../shared/rules/builder/tree/project';
import type {
  AttributeTypeLookup,
  NodePath,
  TreeNode,
} from '../../../../../shared/rules/builder/tree/types';
import type { Span } from '../../../../../shared/rules/ruleParser';
import { EXPRESSION_REFUSAL_TEXT } from '../expression/expressionCopy';
import { refusalText, statusText } from './sentenceCopy';
import type { FocusRule } from './sentenceFocus';

/** The part of the builder the editor writes through. */
export interface SentenceEditingHost {
  /** Replace the expression text; the builder's draft-writing setter. */
  setSource: (next: string) => void;
  /** Write a value's keystroke, which the draft history may fold. Omitted: `setSource`. */
  typeSource?: (next: string) => void;
}

/** Options for {@link useSentenceEditing}. */
export interface UseSentenceEditingOptions {
  /** The surface the expression is written for. */
  surface: Surface;
  /** Attribute types from the org's schema, when loaded. */
  schema?: AttributeTypeLookup;
  /** Whether the schema knows each attribute; without it nothing is called unknown. */
  lookup?: SentenceLookup;
  /** Kept text's **Edit in Text**: switch to the text editor with its span selected. */
  onEditAsText: (span: Span) => void;
}

/** A refusal shown under the row it was refused on. */
export interface SentenceNotice {
  /** The row the intent was refused on. */
  readonly path: NodePath;
  /** The sentence for the refusal. */
  readonly message: string;
}

/** A picker an edit asks to open next, on the row at `row`. */
export type PanelRequest =
  | { readonly row: NodePath; readonly kind: 'step'; readonly path: NodePath }
  | { readonly row: NodePath; readonly kind: 'value'; readonly path: NodePath };

/**
 * A row being added that has no subject yet: its operator chosen from the
 * Tests list (or `none` for "Group: none of…"), its subject still to pick.
 */
export interface PendingRow {
  /** The group it is added to. */
  readonly group: NodePath;
  /** Where among the group's rows. */
  readonly index: number;
  readonly operator: OperatorId;
  /** Whether it is written inside a `none of` group (`!(…)`). */
  readonly negate: boolean;
}

/** Options for {@link SentenceEditing.run}. */
export interface RunOptions {
  /** Write through `typeSource`, and leave the status line clear. */
  readonly keystroke?: boolean;
  /** Where focus goes once the edit lands. */
  readonly focus?: FocusRule;
  /** A picker to open next. */
  readonly panel?: (next: { readonly source: string }) => PanelRequest | null;
}

/** What {@link useSentenceEditing} returns. */
export interface SentenceEditing {
  /** The document. */
  readonly doc: RuleDoc;
  /** The document's tree. */
  readonly tree: TreeNode;
  /** The tree read as a sentence. */
  readonly sentence: Sentence;
  /** The text both were read from. **Untrusted.** */
  readonly source: string;
  /** The context every intent reads with. */
  readonly ctx: SentenceContext;
  /** The refusal on screen, or `null`. */
  readonly notice: SentenceNotice | null;
  /** Dismiss the refusal; focus returns to its row. */
  dismissNotice: () => void;
  /** What the last applied edit did, or `null`. */
  readonly status: string | null;
  /** The row focus belongs on after the last edit, or `null`. */
  readonly focusTarget: NodePath | null;
  /** Mark the focus target handled. */
  clearFocusTarget: () => void;
  /** The path the edit that wrote the current text acted on; `null` for text from elsewhere. */
  readonly editedPath: NodePath | null;
  /** The picker an edit asked to open, or `null`. */
  readonly panel: PanelRequest | null;
  /** Mark the picker request handled. */
  clearPanel: () => void;
  /** The row being added with no subject yet, or `null`. */
  readonly pending: PendingRow | null;
  /** Start (or, with `null`, drop) a row with no subject yet. */
  setPending: (pending: PendingRow | null) => void;
  /**
   * Run an intent's result: write its text, or leave its refusal on `path`.
   *
   * @returns Whether it was applied.
   */
  run: (path: NodePath, result: SentenceEditResult, options?: RunOptions) => boolean;
  /** Open the text editor with a span selected. */
  editAsText: (span: Span) => void;
}

/** A value pinned to the source it was raised against. */
interface Pinned<T> {
  readonly source: string;
  readonly value: T;
}

/** A pinned value, while its source is still the text. */
const live = <T>(pinned: Pinned<T> | null, source: string): T | null =>
  pinned?.source === source ? pinned.value : null;

/**
 * Drive the sentence editor over a document.
 *
 * @param doc - The document, as `createDoc(source)` returns it.
 * @param host - Where an applied edit's text is written.
 * @param options - See {@link UseSentenceEditingOptions}.
 * @returns The editor's state and its `run`.
 */
export function useSentenceEditing(
  doc: RuleDoc,
  host: SentenceEditingHost,
  { surface, schema, lookup, onEditAsText }: UseSentenceEditingOptions,
): SentenceEditing {
  const { source } = doc;
  const { setSource } = host;
  const typeSource = host.typeSource ?? setSource;
  const ctx = useMemo<SentenceContext>(
    () => ({ surface, schema, lookup }),
    [surface, schema, lookup],
  );
  const tree = useMemo(() => projectTree(doc, surface, schema), [doc, surface, schema]);
  const sentence = useMemo(
    () => projectSentence(tree, source, surface, lookup),
    [tree, source, surface, lookup],
  );
  const [notice, setNotice] = useState<Pinned<SentenceNotice> | null>(null);
  const [status, setStatus] = useState<Pinned<string> | null>(null);
  const [focus, setFocus] = useState<Pinned<NodePath> | null>(null);
  const [edited, setEdited] = useState<Pinned<NodePath> | null>(null);
  const [panel, setPanel] = useState<Pinned<PanelRequest> | null>(null);
  const [pending, setPendingState] = useState<Pinned<PendingRow> | null>(null);

  const run = useCallback(
    (path: NodePath, result: SentenceEditResult, options: RunOptions = {}): boolean => {
      const refuse = (message: string): false => {
        setNotice({ source, value: { path, message } });
        return false;
      };
      if (!result.ok) return refuse(refusalText(result));
      setNotice(null);
      if (result.patches.length === 0) {
        setStatus({ source, value: statusText(result.status) });
        return true;
      }
      const patched = applyPatches(source, result.patches);
      if (!patched.ok) return refuse(EXPRESSION_REFUSAL_TEXT['would-not-parse']);
      const text = patched.text;
      if (options.focus) {
        const nextTree = projectTree(createDoc(text), surface, schema);
        const nextSentence = projectSentence(nextTree, text, surface, lookup);
        const target = options.focus({
          tree: nextTree,
          sentence: nextSentence,
          source: text,
          patches: result.patches,
        });
        setFocus(target ? { source: text, value: target } : null);
      }
      const request = options.panel?.({ source: text });
      setPanel(request ? { source: text, value: request } : null);
      setEdited({ source: text, value: path });
      setStatus(options.keystroke ? null : { source: text, value: statusText(result.status) });
      (options.keystroke ? typeSource : setSource)(text);
      return true;
    },
    [lookup, schema, setSource, source, surface, typeSource],
  );

  const shown = live(notice, source);
  const dismissNotice = useCallback(() => {
    if (shown) setFocus({ source, value: shown.path });
    setNotice(null);
  }, [shown, source]);
  const setPending = useCallback(
    (next: PendingRow | null) => setPendingState(next ? { source, value: next } : null),
    [source],
  );

  return {
    doc,
    tree,
    sentence,
    source,
    ctx,
    notice: shown,
    dismissNotice,
    status: live(status, source),
    focusTarget: live(focus, source),
    clearFocusTarget: useCallback(() => setFocus(null), []),
    editedPath: live(edited, source),
    panel: live(panel, source),
    clearPanel: useCallback(() => setPanel(null), []),
    pending: live(pending, source),
    setPending,
    run,
    editAsText: onEditAsText,
  };
}
