/**
 * Tests for the sentence editor's value and step intents: replacing a value
 * and changing its kind, adding, removing and re-ordering steps and setting
 * their arguments — and the type-change rule each applies to the condition
 * whose subject it edits.
 */
import { describe, expect, it } from 'vitest';
import { afterIntent, refusalOf, rowOf } from '../../../../test/factories/sentence';
import { createDoc } from '../document';
import type { AttributeTypeLookup } from '../tree/types';
import type { SentenceContext } from './editKit';
import { addStep, moveStepEarlier, removeStep, setStepArg } from './stepIntents';
import { setValue, setValueKind } from './valueIntents';

const types: AttributeTypeLookup = (_source, path) =>
  ({ email: 'string', roles: 'array', n: 'number', active: 'boolean' })[path] as
    'string' | 'array' | 'number' | 'boolean' | undefined;
const ctx: SentenceContext = { surface: 'groupRule', schema: types };

describe('setValue and setValueKind', () => {
  it('replaces a value and touches nothing else', () => {
    expect(
      afterIntent('user.email  ==  "x" && user.n > 3', (doc) =>
        setValue(doc, ctx, [0, 1], { kind: 'literal', value: 'y' }),
      ),
    ).toBe('user.email  ==  "y" && user.n > 3');
  });

  it('changes a value into text, a number, an attribute, joined text or a fallback', () => {
    const kind = (text: string, path: number[], choice: Parameters<typeof setValueKind>[3]) =>
      afterIntent(text, (doc) => setValueKind(doc, ctx, path, choice));
    expect(kind('user.email == user.n', [0, 1], { kind: 'text' })).toBe('user.email == ""');
    expect(kind('user.n == "x"', [0, 1], { kind: 'number', value: 4 })).toBe('user.n == 4');
    expect(
      kind('user.email == "x"', [0, 1], { kind: 'attribute', source: 'user', path: 'login' }),
    ).toBe('user.email == user.login');
    expect(kind('user.email == "x"', [0, 1], { kind: 'joined' })).toBe('user.email == "x" + ""');
    expect(kind('user.email == "x"', [0, 0], { kind: 'fallback' })).toBe(
      '(user.email ?: "") == "x"',
    );
  });

  it('changes nothing when the value already is that kind', () => {
    expect(
      setValueKind(createDoc('user.email == user.a + "x"'), ctx, [0, 1], { kind: 'joined' }),
    ).toEqual({ ok: true, patches: [], status: { code: 'unchanged' } });
  });

  it('resets the operator when the subject becomes a type it does not fit', () => {
    const result = setValueKind(createDoc('String.stringContains(user.email, "x")'), ctx, [0, 0], {
      kind: 'attribute',
      source: 'user',
      path: 'n',
    });
    expect(result).toMatchObject({ ok: true, status: { code: 'value-changed', reset: 'is' } });
    expect(
      afterIntent('String.stringContains(user.email, "x")', (doc) =>
        setValueKind(doc, ctx, [0, 0], { kind: 'attribute', source: 'user', path: 'roles' }),
      ),
    ).toBe('Arrays.contains(user.roles, "x")');
    expect(
      afterIntent('Arrays.contains({"a", "b"}, user.email)', (doc) =>
        setValueKind(doc, ctx, [0, 1], { kind: 'attribute', source: 'user', path: 'active' }),
      ),
    ).toBe('user.active == true');
  });

  it('keeps the operator when it fits the new type', () => {
    expect(
      afterIntent('user.email != null', (doc) =>
        setValueKind(doc, ctx, [0, 0], { kind: 'attribute', source: 'user', path: 'n' }),
      ),
    ).toBe('user.n != null');
  });

  it('refuses a path that names no value', () => {
    expect(
      refusalOf('user.email == "x"', (doc) => setValueKind(doc, ctx, [0, 7], { kind: 'text' })),
    ).toBe('no-such-value');
  });
});

describe('addStep', () => {
  it('wraps the value in the step, its arguments given or empty', () => {
    expect(
      afterIntent('user.email == "x"', (doc) =>
        addStep(doc, ctx, [0, 0], 'partAfter', [{ kind: 'literal', value: '@' }]),
      ),
    ).toBe('String.substringAfter(user.email, "@") == "x"');
    expect(afterIntent('user.email == "x"', (doc) => addStep(doc, ctx, [0, 0], 'lowerCase'))).toBe(
      'String.toLowerCase(user.email) == "x"',
    );
  });

  it('writes item as an index, and resets the operator for the type it leaves', () => {
    expect(
      afterIntent('Arrays.isEmpty(user.roles)', (doc) => addStep(doc, ctx, [0, 0], 'item')),
    ).toBe('Arrays.isEmpty(user.roles[0])');
    const result = addStep(createDoc('Arrays.contains(user.roles, "a")'), ctx, [0, 0], 'size');
    expect(result).toMatchObject({
      ok: true,
      status: { code: 'step-added', step: 'size', reset: 'is' },
    });
    expect(
      afterIntent('Arrays.contains(user.roles, "a")', (doc) => addStep(doc, ctx, [0, 0], 'size')),
    ).toBe('Arrays.size(user.roles) == "a"');
  });

  it('reads the added step back on the condition’s subject', () => {
    const text = afterIntent('user.email == "x"', (doc) => addStep(doc, ctx, [0, 0], 'length'));
    expect(rowOf(text, [0], types)).toMatchObject({
      kind: 'condition',
      type: 'number',
      subject: { kind: 'chain', steps: [{ id: 'length' }] },
    });
  });

  it('refuses a step that does not fit the value, or that the surface does not offer', () => {
    expect(refusalOf('user.n == 3', (doc) => addStep(doc, ctx, [0, 0], 'lowerCase'))).toBe(
      'step-does-not-fit',
    );
    expect(
      refusalOf('Arrays.isEmpty(user.roles)', (doc) => addStep(doc, ctx, [0, 0], 'clear')),
    ).toBe('step-not-offered');
    expect(refusalOf('user.email == "x"', (doc) => addStep(doc, ctx, [0, 9], 'lowerCase'))).toBe(
      'no-such-value',
    );
  });
});

describe('removeStep, moveStepEarlier and setStepArg', () => {
  const CHAIN = 'String.toLowerCase(String.substringAfter(user.email, "@")) == "x"';

  it('removes a step, leaving what it applied to as written', () => {
    expect(afterIntent(CHAIN, (doc) => removeStep(doc, ctx, [0, 0]))).toBe(
      'String.substringAfter(user.email, "@") == "x"',
    );
    expect(afterIntent(CHAIN, (doc) => removeStep(doc, ctx, [0, 0, 0]))).toBe(
      'String.toLowerCase(user.email) == "x"',
    );
    expect(refusalOf(CHAIN, (doc) => removeStep(doc, ctx, [0, 1]))).toBe('not-a-step');
  });

  it('resets the operator when removing a step changes the subject’s type', () => {
    expect(afterIntent('Arrays.size(user.roles) > 2', (doc) => removeStep(doc, ctx, [0, 0]))).toBe(
      'Arrays.contains(user.roles, 2)',
    );
  });

  it('applies a step one place earlier, its arguments as written', () => {
    expect(afterIntent(CHAIN, (doc) => moveStepEarlier(doc, ctx, [0, 0]))).toBe(
      'String.substringAfter(String.toLowerCase(user.email), "@") == "x"',
    );
    expect(refusalOf(CHAIN, (doc) => moveStepEarlier(doc, ctx, [0, 0, 0]))).toBe(
      'already-innermost',
    );
    expect(
      refusalOf('String.len(String.toLowerCase(user.email)) == 3', (doc) =>
        moveStepEarlier(doc, ctx, [0, 0]),
      ),
    ).toBe('step-does-not-fit');
  });

  it('sets a step’s own argument, item’s position as written from 0', () => {
    expect(
      afterIntent(CHAIN, (doc) =>
        setStepArg(doc, ctx, [0, 0, 0], 0, { kind: 'literal', value: '.' }),
      ),
    ).toBe('String.toLowerCase(String.substringAfter(user.email, ".")) == "x"');
    expect(
      afterIntent('user.roles[0] == "a"', (doc) =>
        setStepArg(doc, ctx, [0, 0], 0, { kind: 'literal', value: 2 }),
      ),
    ).toBe('user.roles[2] == "a"');
    expect(
      refusalOf(CHAIN, (doc) => setStepArg(doc, ctx, [0, 0], 0, { kind: 'literal', value: 2 })),
    ).toBe('index-out-of-range');
  });
});
