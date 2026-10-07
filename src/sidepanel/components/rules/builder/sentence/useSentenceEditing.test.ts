/**
 * The sentence editor's plumbing: what an applied or refused intent leaves
 * behind (the text written, the notice, the focus target, the edited path),
 * driven through the verbs the components call (`sentenceActions`) over text
 * held the way the builder's draft holds it.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { createDoc } from '../../../../../shared/rules/builder/document';
import type { AttributeTypeLookup } from '../../../../../shared/rules/builder/tree/types';
import { EXPRESSION_REFUSAL_TEXT } from '../expression/expressionCopy';
import { sentenceActions, type SentenceActions } from './sentenceActions';
import { SENTENCE_REFUSAL_TEXT } from './sentenceCopy';
import { useSentenceEditing, type SentenceEditing } from './useSentenceEditing';

const types: AttributeTypeLookup = (source, path) =>
  source === 'user' ? ({ department: 'string', level: 'number' } as const)[path] : undefined;

/** Render the hook over a source held like the builder's draft, re-rendering on every write. */
function setup(initial: string) {
  let source = initial;
  const setSource = vi.fn((next: string) => {
    source = next;
  });
  const typeSource = vi.fn((next: string) => {
    source = next;
  });
  const onEditAsText = vi.fn();
  const hook = renderHook(
    ({ text }: { text: string }) =>
      useSentenceEditing(
        createDoc(text),
        { setSource, typeSource },
        { surface: 'groupRule', schema: types, onEditAsText },
      ),
    { initialProps: { text: source } },
  );
  /** Run a verb, then re-render with the text it wrote, as the host would. */
  const run = (fn: (actions: SentenceActions, editing: SentenceEditing) => void): void => {
    act(() => fn(sentenceActions(hook.result.current), hook.result.current));
    hook.rerender({ text: source });
  };
  return { hook, run, text: () => source, setSource, typeSource, onEditAsText };
}

const dept = { kind: 'attribute', source: 'user', path: 'department' } as const;
const compareDept = {
  kind: 'compare',
  operator: 'eq',
  left: dept,
  right: { kind: 'literal', value: '' },
} as const;

describe('useSentenceEditing — what an edit writes', () => {
  it('writes an applied edit through setSource, and says what it did', () => {
    const t = setup('user.department == "Sales" && user.level > 3');
    t.run((a) => a.remove([0]));
    expect(t.text()).toBe('user.level > 3');
    expect(t.setSource).toHaveBeenCalledTimes(1);
    expect(t.hook.result.current.status).toEqual(expect.any(String));
  });

  it('writes a value’s keystroke through typeSource, and says nothing', () => {
    const t = setup('user.department == "Eng"');
    t.run((a) => a.setValue([0], [0, 1], { kind: 'literal', value: 'Engi' }, true));
    expect(t.text()).toBe('user.department == "Engi"');
    expect(t.typeSource).toHaveBeenLastCalledWith('user.department == "Engi"');
    expect(t.setSource).not.toHaveBeenCalled();
    expect(t.hook.result.current.status).toBeNull();
  });

  it('adds a condition typed by the schema to the end of a group', () => {
    const t = setup('user.level > 3');
    t.run((a) => a.addRow([], 1, compareDept));
    expect(t.text()).toBe('user.level > 3 && user.department == ""');
  });

  it('adds group membership by id, any-of for several ids', () => {
    const t = setup('user.level > 3');
    t.run((a) => a.addMembership([], 1, ['00gFAKE1', '00gFAKE2']));
    expect(t.text()).toBe('user.level > 3 && isMemberOfAnyGroup("00gFAKE1", "00gFAKE2")');
  });

  it('carries text exactly as written when a row moves', () => {
    const t = setup('user.a == "1" and user.b  ==  "2"');
    t.run((a) => a.move([1], 'up'));
    expect(t.text()).toBe('user.b  ==  "2" and user.a == "1"');
  });
});

describe('useSentenceEditing — refusals', () => {
  it('leaves a notice on the refused row and writes nothing', () => {
    const t = setup('user.a == "1" && user.b == "2"');
    t.run((a) => a.move([0], 'up'));
    expect(t.setSource).not.toHaveBeenCalled();
    expect(t.hook.result.current.notice).toEqual({
      path: [0],
      message: SENTENCE_REFUSAL_TEXT['already-first'],
    });
  });

  it('names the printer’s reason for a value it cannot write', () => {
    const t = setup('user.department == "x"');
    t.run((a) => a.setValue([0], [0, 1], { kind: 'literal', value: Number.NaN }, true));
    expect(t.text()).toBe('user.department == "x"');
    expect(t.hook.result.current.notice).toEqual({
      path: [0],
      message: EXPRESSION_REFUSAL_TEXT['non-finite'],
    });
  });

  it('refuses a membership with no groups', () => {
    const t = setup('user.level > 3');
    t.run((a) => a.addMembership([], 1, []));
    expect(t.text()).toBe('user.level > 3');
    expect(t.hook.result.current.notice).toMatchObject({ path: [] });
  });

  it('refuses ignore case on a number comparison', () => {
    const t = setup('user.level > 3');
    t.run((a) => a.setIgnoreCase([0], true));
    expect(t.text()).toBe('user.level > 3');
    expect(t.hook.result.current.notice).toMatchObject({ path: [0] });
  });

  it('retires the notice once the text changes from anywhere', () => {
    const t = setup('user.a == "1" && user.b == "2"');
    t.run((a) => a.move([0], 'up'));
    expect(t.hook.result.current.notice).not.toBeNull();
    t.hook.rerender({ text: 'user.a == "1"' });
    expect(t.hook.result.current.notice).toBeNull();
  });

  it('retires the notice once a later edit applies', () => {
    const t = setup('user.a == "1" && user.b == "2"');
    t.run((a) => a.move([0], 'up'));
    t.run((a) => a.move([0], 'down'));
    expect(t.hook.result.current.notice).toBeNull();
  });

  it('returns focus to the row it was refused on when dismissed', () => {
    const t = setup('user.a == "1" && user.b == "2"');
    t.run((a) => a.move([1], 'down'));
    t.run((_a, e) => e.dismissNotice());
    expect(t.hook.result.current.notice).toBeNull();
    expect(t.hook.result.current.focusTarget).toEqual([1]);
  });

  it('hands an island’s span to Edit in Text', () => {
    const t = setup('user.a.b == "1"');
    t.run((_a, e) => e.editAsText([0, 8]));
    expect(t.onEditAsText).toHaveBeenCalledWith([0, 8]);
  });
});

describe('useSentenceEditing — focus targets', () => {
  it('follows a moved row', () => {
    const t = setup('user.a == "1" && user.b == "2" && user.c == "3"');
    t.run((a) => a.move([0], 'down'));
    expect(t.hook.result.current.focusTarget).toEqual([1]);
  });

  it('lands on the next row after a delete, else the previous', () => {
    const t = setup('user.a == "1" && user.b == "2" && user.c == "3"');
    t.run((a) => a.remove([1]));
    expect(t.hook.result.current.focusTarget).toEqual([1]);
    t.run((a) => a.remove([1]));
    expect(t.hook.result.current.focusTarget).toEqual([0]);
  });

  it('lands on the root when the only row is deleted', () => {
    const t = setup('user.a == "1"');
    t.run((a) => a.remove([0]));
    expect(t.text()).toBe('');
    expect(t.hook.result.current.focusTarget).toEqual([]);
  });

  it('lands on a new row', () => {
    const t = setup('user.a == "1"');
    t.run((a) => a.addRow([], 1, compareDept));
    expect(t.hook.result.current.focusTarget).toEqual([1]);
  });

  it('follows a row moved out of its group', () => {
    const t = setup('user.a == "1" && (user.b == "2" || user.c == "3" || user.d == "4")');
    t.run((a) => a.moveOut([1, 0]));
    expect(t.text()).toBe('user.a == "1" && (user.c == "3" || user.d == "4") && user.b == "2"');
    expect(t.hook.result.current.focusTarget).toEqual([2]);
  });

  it('follows a duplicate to the copy', () => {
    const t = setup('user.a == "1" && user.b == "2"');
    t.run((a) => a.duplicate([0]));
    expect(t.text()).toBe('user.a == "1" && user.a == "1" && user.b == "2"');
    expect(t.hook.result.current.focusTarget).toEqual([1]);
  });

  it('keeps no focus target once the text moves on', () => {
    const t = setup('user.a == "1" && user.b == "2"');
    t.run((a) => a.move([0], 'down'));
    t.hook.rerender({ text: 'user.z == "9"' });
    expect(t.hook.result.current.focusTarget).toBeNull();
  });
});

describe('useSentenceEditing — edited path', () => {
  it('names the path the last edit acted on, and nothing for text written elsewhere', () => {
    const t = setup('user.a == "1" && user.b == "2"');
    expect(t.hook.result.current.editedPath).toBeNull();
    t.run((a) => a.remove([1]));
    expect(t.hook.result.current.editedPath).toEqual([1]);
    t.hook.rerender({ text: 'user.c == "3"' });
    expect(t.hook.result.current.editedPath).toBeNull();
  });
});

describe('useSentenceEditing — a row with no subject yet', () => {
  it('lives in the editor, and is dropped when the text changes', () => {
    const t = setup('user.level > 3');
    t.run((_a, e) => e.setPending({ group: [], index: 1, operator: 'contains', negate: false }));
    expect(t.hook.result.current.pending).toMatchObject({ operator: 'contains' });
    expect(t.text()).toBe('user.level > 3');
    t.hook.rerender({ text: 'user.level > 4' });
    expect(t.hook.result.current.pending).toBeNull();
  });
});
