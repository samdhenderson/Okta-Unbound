/**
 * The draft undo history: discrete edits are one entry each, a typing run folds into
 * one, undo and redo walk the entries, a new edit drops what redo held, the stack is
 * capped, keys never share a stack, and a cleared or bypassed history offers nothing.
 *
 * Each harness drives one key's text through `useDraftHistoryControls` the way the
 * builder does, with the store's clock injected so the typing pause is deterministic.
 */
import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import {
  DRAFT_HISTORY_LIMIT,
  TYPING_PAUSE_MS,
  useDraftHistory,
  useDraftHistoryControls,
} from './useDraftHistory';
import type { StatusMessage } from '../../../../shared/rules/builder/sentence/editKit';
import type { RuleDraftKey } from './useRuleDrafts';

/** A test clock the store reads. */
function makeClock() {
  let at = 0;
  return { now: () => at, advance: (ms: number) => (at += ms) };
}

/** Two keys' texts over one store, each bound as the builder binds its own. */
function setup(initial = '') {
  const clock = makeClock();
  const hook = renderHook(() => {
    const history = useDraftHistory({ now: clock.now });
    const [texts, setTexts] = useState<Record<RuleDraftKey, string>>({
      'new:1': initial,
      'rule:00gFAKE': initial,
    });
    const writer = (key: RuleDraftKey) => (next: string) =>
      setTexts((prev) => ({ ...prev, [key]: next }));
    const a = useDraftHistoryControls({
      history,
      draftKey: 'new:1',
      source: texts['new:1'],
      setSource: writer('new:1'),
    });
    const b = useDraftHistoryControls({
      history,
      draftKey: 'rule:00gFAKE',
      source: texts['rule:00gFAKE'],
      setSource: writer('rule:00gFAKE'),
    });
    return { a, b, texts, setTexts };
  });
  const a = () => hook.result.current.a;
  const b = () => hook.result.current.b;
  const textA = () => hook.result.current.texts['new:1'];
  const textB = () => hook.result.current.texts['rule:00gFAKE'];
  /** Type `chars` one keystroke at a time into key A, `gap` ms apart. */
  const typeA = (chars: string, gap = 10) => {
    for (const char of chars) {
      clock.advance(gap);
      act(() => a().type(textA() + char));
    }
  };
  return { hook, clock, a, b, textA, textB, typeA };
}

describe('useDraftHistory', () => {
  it('offers nothing before the first edit', () => {
    const { a } = setup('user.title == "Lead"');
    expect(a().canUndo).toBe(false);
    expect(a().canRedo).toBe(false);
  });

  it('records each discrete edit as its own entry and undoes them in order', () => {
    const { a, textA } = setup('x');
    act(() => a().edit('x && y'));
    act(() => a().edit('x && y && z'));
    expect(a().canUndo).toBe(true);
    act(() => a().undo());
    expect(textA()).toBe('x && y');
    act(() => a().undo());
    expect(textA()).toBe('x');
    expect(a().canUndo).toBe(false);
  });

  it('folds a typed word into one entry', () => {
    const { a, textA, typeA } = setup('');
    typeA('user');
    expect(textA()).toBe('user');
    act(() => a().undo());
    expect(textA()).toBe('');
    expect(a().canUndo).toBe(false);
  });

  it('starts a new entry at the next word, keeping the spaces with the word before', () => {
    const { a, textA, typeA } = setup('');
    typeA('foo bar');
    act(() => a().undo());
    expect(textA()).toBe('foo ');
    act(() => a().undo());
    expect(textA()).toBe('');
  });

  it('starts a new entry after a pause in typing', () => {
    const { a, textA, typeA } = setup('');
    typeA('ab');
    typeA('cd', TYPING_PAUSE_MS);
    act(() => a().undo());
    expect(textA()).toBe('abc');
    act(() => a().undo());
    expect(textA()).toBe('ab');
  });

  it('keeps backspaces apart from the typing before them', () => {
    const { clock, a, textA, typeA } = setup('');
    typeA('abc');
    clock.advance(10);
    act(() => a().type('ab'));
    clock.advance(10);
    act(() => a().type('a'));
    act(() => a().undo());
    expect(textA()).toBe('abc');
  });

  it('records a paste typed into the field as its own entry', () => {
    const { clock, a, textA, typeA } = setup('');
    typeA('a');
    clock.advance(10);
    act(() => a().type('a == "pasted"'));
    act(() => a().undo());
    expect(textA()).toBe('a');
  });

  it('does not fold typing into a discrete edit before it', () => {
    const { a, textA, typeA } = setup('');
    act(() => a().edit('x'));
    typeA('y');
    act(() => a().undo());
    expect(textA()).toBe('x');
  });

  it('redoes what undo stepped back over', () => {
    const { a, textA } = setup('x');
    act(() => a().edit('x && y'));
    act(() => a().undo());
    expect(a().canRedo).toBe(true);
    act(() => a().redo());
    expect(textA()).toBe('x && y');
    expect(a().canRedo).toBe(false);
    expect(a().canUndo).toBe(true);
  });

  it('drops the redo entries on a new edit', () => {
    const { a, textA } = setup('x');
    act(() => a().edit('x && y'));
    act(() => a().undo());
    act(() => a().edit('x || z'));
    expect(a().canRedo).toBe(false);
    act(() => a().redo());
    expect(textA()).toBe('x || z');
  });

  it('keeps at most the cap, dropping the oldest', () => {
    const { a, textA } = setup('0');
    for (let i = 1; i <= DRAFT_HISTORY_LIMIT + 5; i += 1) act(() => a().edit(String(i)));
    let steps = 0;
    while (a().canUndo) {
      act(() => a().undo());
      steps += 1;
    }
    expect(steps).toBe(DRAFT_HISTORY_LIMIT);
    expect(textA()).toBe('5');
  });

  it('keeps each draft key to its own history', () => {
    const { a, b, textA, textB } = setup('x');
    act(() => a().edit('x && a'));
    act(() => b().edit('x && b'));
    act(() => a().undo());
    expect(textA()).toBe('x');
    expect(textB()).toBe('x && b');
    expect(b().canUndo).toBe(true);
    expect(a().canUndo).toBe(false);
  });

  it('offers nothing once cleared — a discard or a save', () => {
    const { a } = setup('x');
    act(() => a().edit('x && y'));
    act(() => a().undo());
    act(() => a().clear());
    expect(a().canUndo).toBe(false);
    expect(a().canRedo).toBe(false);
  });

  it('drops a history the text moved away from without it', () => {
    const { hook, a, textA } = setup('x');
    act(() => a().edit('x && y'));
    // A discard from the rule's own rung puts the text back with no history call.
    act(() => hook.result.current.setTexts((prev) => ({ ...prev, 'new:1': 'x' })));
    expect(a().canUndo).toBe(false);
    act(() => a().undo());
    expect(textA()).toBe('x');
  });
});

describe('useDraftHistory messages', () => {
  const ADDED: StatusMessage = { code: 'added' };
  const UNCHANGED: StatusMessage = { code: 'unchanged' };

  it('reports the message of the entry undone, then of the entry redone', () => {
    const { a } = setup('x');
    act(() => a().edit('x && y', ADDED));
    expect(a().lastStep).toBeNull();
    act(() => a().undo());
    expect(a().lastStep).toEqual({ direction: 'undo', message: ADDED });
    act(() => a().redo());
    expect(a().lastStep).toEqual({ direction: 'redo', message: ADDED });
  });

  it('pairs each message with its own edit across several entries', () => {
    const { a } = setup('x');
    act(() => a().edit('x && y', ADDED));
    act(() => a().edit('x && y && z', UNCHANGED));
    act(() => a().undo());
    expect(a().lastStep?.message).toEqual(UNCHANGED);
    act(() => a().undo());
    expect(a().lastStep?.message).toEqual(ADDED);
    act(() => a().redo());
    expect(a().lastStep?.message).toEqual(ADDED);
  });

  it('has no message for an entry recorded without one', () => {
    const { a } = setup('x');
    act(() => a().edit('x && y'));
    act(() => a().undo());
    expect(a().lastStep).toEqual({ direction: 'undo', message: undefined });
  });

  it('keeps one entry for folded typing, with a message only when one was supplied', () => {
    const { a, textA, typeA } = setup('');
    typeA('abc');
    act(() => a().undo());
    expect(textA()).toBe('');
    expect(a().lastStep?.message).toBeUndefined();
    act(() => a().redo());
    act(() => a().type(textA() + 'd', ADDED));
    act(() => a().undo());
    expect(textA()).toBe('abc');
    expect(a().lastStep?.message).toEqual(ADDED);
    expect(a().canUndo).toBe(true);
  });

  it('forgets the step once the draft is written to or cleared', () => {
    const { a } = setup('x');
    act(() => a().edit('x && y', ADDED));
    act(() => a().undo());
    act(() => a().edit('x || y'));
    expect(a().lastStep).toBeNull();
    act(() => a().undo());
    act(() => a().clear());
    expect(a().lastStep).toBeNull();
  });

  it('keeps the limit with messages attached', () => {
    const { a, textA } = setup('0');
    for (let i = 1; i <= DRAFT_HISTORY_LIMIT + 5; i += 1) {
      act(() => a().edit(String(i), ADDED));
    }
    for (let i = 0; i < DRAFT_HISTORY_LIMIT + 5; i += 1) act(() => a().undo());
    expect(textA()).toBe('5');
    expect(a().canUndo).toBe(false);
  });
});
