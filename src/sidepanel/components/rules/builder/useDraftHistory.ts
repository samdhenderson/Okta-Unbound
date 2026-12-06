/**
 * @module sidepanel/components/rules/builder/useDraftHistory
 * @description The builder's draft undo/redo: a stack of condition-text snapshots per draft
 * key, held in memory and never persisted.
 *
 * @remarks
 * - {@link useDraftHistory} is the store. `RuleBuilderRung` owns the one instance, so each
 *   draft key's history survives the builder remounting for another key, and keys never share
 *   a stack. {@link useDraftHistoryControls} binds the store to one rung's text by wrapping
 *   the builder's setter, so every write records a snapshot.
 * - A **discrete** edit (a visual intent, a lint fix, an accepted suggestion, a paste) is one
 *   entry.
 * - A **keystroke** folds into the entry before it while the typing continues: the same kind
 *   of single-character change (word characters, then the spaces after them, or backspaces),
 *   each within {@link TYPING_PAUSE_MS} of the last. A new word, a switch between typing and
 *   deleting, or a pause starts a new entry.
 * - A history is a chain ending at the text on screen. When the text moved without it (a
 *   discard from the rule's own rung, a save), the chain is stale and is dropped the next time
 *   it is read, so undo never resurrects text from before. Discard and save also clear it
 *   outright.
 * - An entry may carry the {@link StatusMessage} of the edit that produced it, passed with the
 *   write. A folded typing entry keeps one only if a keystroke supplied it. Undo and redo
 *   report the message of the entry they stepped over as {@link DraftHistory.lastStep}; the
 *   caller words it (`undoText`).
 * - At most {@link DRAFT_HISTORY_LIMIT} entries are kept per key, and the oldest go first. The
 *   snapshots are tenant-shaped text and are never logged.
 *
 * @see docs/rule-builder.md
 */
import { useCallback, useMemo, useState } from 'react';
import type { StatusMessage } from '../../../../shared/rules/builder/sentence/editKit';
import type { RuleDraftKey } from './useRuleDrafts';

/** The most undo entries one draft keeps; older ones are dropped. */
export const DRAFT_HISTORY_LIMIT = 100;

/** How long typing may pause and still fold into the same undo entry. */
export const TYPING_PAUSE_MS = 1000;

/** How a write reached the text: a discrete edit, or a keystroke that may fold. */
export type DraftEditKind = 'edit' | 'type';

/** The single-character change a keystroke made; anything wider is not one. */
type KeystrokeShape = 'word' | 'space' | 'delete';

/** The typing run the newest entry is still absorbing. */
interface TypingRun {
  /** When its last keystroke landed, on the store's clock. */
  readonly at: number;
  /** What its last keystroke did. */
  readonly shape: KeystrokeShape;
}

/** A text in the chain, with what the edit that produced it did, if the caller said. */
interface Snapshot {
  /** The condition text. */
  readonly text: string;
  /** The status of the edit that produced `text`; absent for the starting text or an unreported edit. */
  readonly message?: StatusMessage;
}

/** Which way a history step went. */
export type DraftStepDirection = 'undo' | 'redo';

/** The last undo or redo a draft took. */
export interface DraftStep {
  /** Which way it went. */
  readonly direction: DraftStepDirection;
  /** What the edit it undid or redid did; absent when none was recorded. */
  readonly message?: StatusMessage;
}

/** One draft key's history. */
interface KeyHistory {
  /** Snapshots undo returns to, oldest first. */
  readonly past: readonly Snapshot[];
  /** Snapshots redo returns to, the next one last. */
  readonly future: readonly Snapshot[];
  /** The text this history ends at. A different text on screen makes it stale. */
  readonly present: string;
  /** The status of the edit that produced `present`, if one was recorded. */
  readonly presentMessage?: StatusMessage;
  /** The open typing run, or `null` after a discrete edit, an undo or a redo. */
  readonly typing: TypingRun | null;
}

/** The store {@link useDraftHistory} returns. Every method is keyed by draft. */
export interface DraftHistory {
  /**
   * Record a write of `next` over `current`, the text on screen. `message` says what
   * the edit did, for undo to report; omit it and the entry has none.
   */
  record: (
    key: RuleDraftKey,
    current: string,
    next: string,
    kind: DraftEditKind,
    message?: StatusMessage,
  ) => void;
  /** Step back from `current`. Returns the text to show, or `null` when there is none. */
  undo: (key: RuleDraftKey, current: string) => string | null;
  /** Step forward from `current`. Returns the text to show, or `null` when there is none. */
  redo: (key: RuleDraftKey, current: string) => string | null;
  /** Drop `key`'s history. */
  clear: (key: RuleDraftKey) => void;
  /** Whether undo from `current` has an entry to return to. */
  canUndo: (key: RuleDraftKey, current: string) => boolean;
  /** Whether redo from `current` has an entry to return to. */
  canRedo: (key: RuleDraftKey, current: string) => boolean;
  /**
   * The last undo or redo and the draft it was on; `null` before one, and again after
   * any write or {@link DraftHistory.clear} on that draft.
   */
  lastStep: { readonly key: RuleDraftKey; readonly step: DraftStep } | null;
}

/** Options for {@link useDraftHistory}. */
export interface UseDraftHistoryOptions {
  /** The clock keystrokes are timed on, in ms. A test's seam; defaults to `Date.now`. */
  now?: () => number;
}

/** What a change from `before` to `after` was, if it was one keystroke. */
function keystrokeShape(before: string, after: string): KeystrokeShape | null {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) {
    start += 1;
  }
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  const removed = endBefore - start;
  const inserted = after.slice(start, endAfter);
  if (removed === 0 && inserted.length === 1) return /\s/.test(inserted) ? 'space' : 'word';
  if (removed === 1 && inserted.length === 0) return 'delete';
  // A paste, a cut, a replaced selection: wider than a keystroke, so its own entry.
  return null;
}

/** Whether a keystroke shaped `next` continues a run whose last keystroke was `prev`. */
function continuesRun(prev: KeystrokeShape, next: KeystrokeShape): boolean {
  switch (next) {
    case 'word':
      return prev === 'word';
    case 'space':
      // The spaces after a word belong to it; the next word starts a new entry.
      return prev === 'word' || prev === 'space';
    case 'delete':
      return prev === 'delete';
  }
}

/** Append `text` to `past`, dropping the oldest entries past the cap. */
function pushCapped(past: readonly Snapshot[], entry: Snapshot): readonly Snapshot[] {
  const next = [...past, entry];
  return next.length > DRAFT_HISTORY_LIMIT ? next.slice(next.length - DRAFT_HISTORY_LIMIT) : next;
}

/**
 * Hold every draft key's undo history in memory.
 *
 * @param options - See {@link UseDraftHistoryOptions}.
 * @returns The keyed store.
 */
export function useDraftHistory({ now = Date.now }: UseDraftHistoryOptions = {}): DraftHistory {
  const [histories, setHistories] = useState<ReadonlyMap<RuleDraftKey, KeyHistory>>(
    () => new Map(),
  );

  /** `key`'s history if it still ends at `current`; a fresh one if it is stale or absent. */
  const live = useCallback(
    (key: RuleDraftKey, current: string): KeyHistory => {
      const held = histories.get(key);
      if (held && held.present === current) return held;
      return { past: [], future: [], present: current, typing: null };
    },
    [histories],
  );

  const [lastStep, setLastStep] = useState<DraftHistory['lastStep']>(null);

  const put = useCallback((key: RuleDraftKey, history: KeyHistory) => {
    setHistories((prev) => new Map(prev).set(key, history));
  }, []);

  const record = useCallback(
    (
      key: RuleDraftKey,
      current: string,
      next: string,
      kind: DraftEditKind,
      message?: StatusMessage,
    ) => {
      if (next === current) return;
      const held = live(key, current);
      const shape = kind === 'type' ? keystrokeShape(current, next) : null;
      const at = now();
      const folds =
        shape !== null &&
        held.typing !== null &&
        at - held.typing.at < TYPING_PAUSE_MS &&
        continuesRun(held.typing.shape, shape);
      setLastStep((prev) => (prev?.key === key ? null : prev));
      put(key, {
        past: folds
          ? held.past
          : pushCapped(held.past, { text: current, message: held.presentMessage }),
        future: [],
        present: next,
        presentMessage: folds ? (message ?? held.presentMessage) : message,
        typing: shape === null ? null : { at, shape },
      });
    },
    [live, now, put],
  );

  const undo = useCallback(
    (key: RuleDraftKey, current: string): string | null => {
      const held = live(key, current);
      const back = held.past.at(-1);
      if (back === undefined) return null;
      put(key, {
        past: held.past.slice(0, -1),
        future: [...held.future, { text: current, message: held.presentMessage }],
        present: back.text,
        presentMessage: back.message,
        typing: null,
      });
      setLastStep({ key, step: { direction: 'undo', message: held.presentMessage } });
      return back.text;
    },
    [live, put],
  );

  const redo = useCallback(
    (key: RuleDraftKey, current: string): string | null => {
      const held = live(key, current);
      const forward = held.future.at(-1);
      if (forward === undefined) return null;
      put(key, {
        past: pushCapped(held.past, { text: current, message: held.presentMessage }),
        future: held.future.slice(0, -1),
        present: forward.text,
        presentMessage: forward.message,
        typing: null,
      });
      setLastStep({ key, step: { direction: 'redo', message: forward.message } });
      return forward.text;
    },
    [live, put],
  );

  const clear = useCallback((key: RuleDraftKey) => {
    setLastStep((prev) => (prev?.key === key ? null : prev));
    setHistories((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
  }, []);

  const canUndo = useCallback(
    (key: RuleDraftKey, current: string) => live(key, current).past.length > 0,
    [live],
  );
  const canRedo = useCallback(
    (key: RuleDraftKey, current: string) => live(key, current).future.length > 0,
    [live],
  );

  return useMemo(
    () => ({ record, undo, redo, clear, canUndo, canRedo, lastStep }),
    [record, undo, redo, clear, canUndo, canRedo, lastStep],
  );
}

/** Options for {@link useDraftHistoryControls}. */
export interface UseDraftHistoryControlsOptions {
  /** The store, from {@link useDraftHistory}. */
  history: DraftHistory;
  /** Which draft this rung edits. */
  draftKey: RuleDraftKey;
  /** The text on screen. */
  source: string;
  /** The builder's draft-writing setter, which the controls wrap. */
  setSource: (next: string) => void;
}

/** What {@link useDraftHistoryControls} returns: one rung's view of its history. */
export interface DraftHistoryControls {
  /**
   * Write a discrete edit as one undo entry. Hand it out in place of the builder's
   * setter. `message` says what the edit did, for {@link DraftHistoryControls.lastStep}.
   */
  edit: (next: string, message?: StatusMessage) => void;
  /**
   * Write a keystroke, which folds into the typing run before it. `message` is kept
   * on the folded entry only when given.
   */
  type: (next: string, message?: StatusMessage) => void;
  /** Return to the previous entry. A no-op when there is none. */
  undo: () => void;
  /** Return to the entry undo left. A no-op when there is none. */
  redo: () => void;
  /** Whether {@link DraftHistoryControls.undo} has an entry to return to. */
  canUndo: boolean;
  /** Whether {@link DraftHistoryControls.redo} has an entry to return to. */
  canRedo: boolean;
  /** The last undo or redo on this draft, for the status line; `null` once it is written to or cleared. */
  lastStep: DraftStep | null;
  /** Drop this draft's history, after a discard or a save. */
  clear: () => void;
}

/**
 * Bind the history store to one rung's text.
 *
 * @param options - See {@link UseDraftHistoryControlsOptions}.
 */
export function useDraftHistoryControls({
  history,
  draftKey,
  source,
  setSource,
}: UseDraftHistoryControlsOptions): DraftHistoryControls {
  const edit = useCallback(
    (next: string, message?: StatusMessage) => {
      history.record(draftKey, source, next, 'edit', message);
      setSource(next);
    },
    [history, draftKey, source, setSource],
  );
  const type = useCallback(
    (next: string, message?: StatusMessage) => {
      history.record(draftKey, source, next, 'type', message);
      setSource(next);
    },
    [history, draftKey, source, setSource],
  );
  const undo = useCallback(() => {
    const back = history.undo(draftKey, source);
    if (back !== null) setSource(back);
  }, [history, draftKey, source, setSource]);
  const redo = useCallback(() => {
    const forward = history.redo(draftKey, source);
    if (forward !== null) setSource(forward);
  }, [history, draftKey, source, setSource]);
  const clear = useCallback(() => history.clear(draftKey), [history, draftKey]);

  return useMemo(
    () => ({
      edit,
      type,
      undo,
      redo,
      canUndo: history.canUndo(draftKey, source),
      canRedo: history.canRedo(draftKey, source),
      lastStep: history.lastStep?.key === draftKey ? history.lastStep.step : null,
      clear,
    }),
    [edit, type, undo, redo, history, draftKey, source, clear],
  );
}
