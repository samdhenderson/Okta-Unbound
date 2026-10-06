/**
 * Tests for reading a tree as a sentence: groups and what `!` means, the
 * kinds of row, the kinds of value, a value surface's roots, the attribute
 * standing, and ignore case.
 */
import { describe, expect, it } from 'vitest';
import type { AttributeTypeLookup } from '../tree/types';
import { rootOf, rowOf, sentenceOf } from '../../../../test/factories/sentence';
import type { SentenceItem } from './types';

/** A row as `kind:detail`, for comparing a group's rows at a glance. */
function brief(item: SentenceItem): string {
  switch (item.kind) {
    case 'group':
      return `${item.mode}[${item.children.map(brief).join(', ')}]`;
    case 'condition':
      return `${item.operator}`;
    case 'membership':
      return `${item.negated ? '!' : ''}member:${item.by}`;
    default:
      return item.kind;
  }
}

const shape = (text: string): string => brief(rootOf(text));

describe('projectSentence — groups', () => {
  it('reads && and || as all and any, nested by their parentheses', () => {
    expect(shape('user.a == "x" && (user.b == "y" || user.c == "z")')).toBe('all[is, any[is, is]]');
  });

  it('reads `!` around an || group as none of its rows', () => {
    const root = rootOf('!(user.a == "x" || user.b == "y")');
    expect(brief(root)).toBe('none[is, is]');
    expect(root).toMatchObject({ path: [0], container: [0, 0], implicit: false });
    expect(root.children.map((child) => child.path)).toEqual([
      [0, 0, 0],
      [0, 0, 1],
    ]);
  });

  it('reads `!(a && b)` as none of [all of [a, b]] — not both — never as none of [a, b]', () => {
    const root = rootOf('!(user.a == "x" && user.b == "y")');
    expect(brief(root)).toBe('none[all[is, is]]');
    expect(root.container).toBeUndefined();
  });

  it('reads `!` around anything with no inverse as a none group of one', () => {
    expect(shape('user.c == "z" && !(user.n > 5)')).toBe('all[is, none[gt]]');
    expect(shape('user.c == "z" && !String.len(user.a)')).toBe('all[is, none[value]]');
    expect(shape('user.c == "z" && !String.startsWith(user.a)')).toBe('all[is, none[function]]');
  });

  it('reads an inverse operator or a negated membership in place of a `!`', () => {
    expect(shape('!(user.a == "x") && !isMemberOfGroup("00gFAKE00000000000A1")')).toBe(
      'all[isNot, !member:ids]',
    );
  });

  it('keeps the implicit root around a single row, and makes a lone none group the root', () => {
    expect(rootOf('user.a == "x"')).toMatchObject({ mode: 'all', implicit: true, container: [] });
    expect(rootOf('')).toMatchObject({ mode: 'all', implicit: true, children: [] });
    expect(rootOf('!(user.a == "x" || user.b == "y")').mode).toBe('none');
  });
});

describe('projectSentence — rows', () => {
  it('reads a membership by ids, by name, by any name and by pattern', () => {
    expect(
      rowOf('isMemberOfAnyGroup("00gFAKE00000000000A1", "00gFAKE00000000000A2")', [0]),
    ).toMatchObject({
      kind: 'membership',
      by: 'ids',
      call: [0],
      groupIds: ['00gFAKE00000000000A1', '00gFAKE00000000000A2'],
      negated: false,
    });
    expect(rowOf('isMemberOfGroupNameStartsWith("Eng")', [0])).toMatchObject({
      by: 'nameStartsWith',
      names: [{ kind: 'literal', value: 'Eng' }],
    });
    expect(rowOf('!isMemberOfGroupName(user.department)', [0])).toMatchObject({
      by: 'name',
      call: [0, 0],
      negated: true,
      names: [{ kind: 'attribute', attribute: 'department' }],
    });
  });

  it('reads a by-id membership with an id that is not a literal as a generic test', () => {
    expect(rowOf('isMemberOfGroup(user.groupId)', [0])).toMatchObject({ kind: 'function' });
  });

  it('reads any other boolean call generically, a value as a value row, an island as kept', () => {
    expect(rowOf('user.c == "z" && user.a * 2', [1])).toMatchObject({
      kind: 'kept',
      reason: 'arithmetic',
    });
    expect(rowOf('user.a + 1 == 2', [0])).toMatchObject({
      kind: 'condition',
      subject: { kind: 'kept', reason: 'arithmetic' },
    });
    expect(rowOf('Time.now() == null && user.isContractor', [1])).toMatchObject({
      kind: 'value',
      value: { kind: 'attribute', attribute: 'isContractor' },
    });
    expect(rowOf('user.c == "z" && String.startsWith(user.a)', [1])).toMatchObject({
      kind: 'function',
      call: { name: 'String.startsWith', args: [{ kind: 'attribute' }] },
    });
  });

  it('types a condition by its subject, else by what it is written against', () => {
    const schema: AttributeTypeLookup = (_s, path) => (path === 'n' ? 'number' : undefined);
    expect(rowOf('user.n == "5"', [0], schema)).toMatchObject({ type: 'number' });
    expect(rowOf('user.a == 5', [0])).toMatchObject({ type: 'number' });
    expect(rowOf('String.startsWith(user.a, user.b)', [0])).toMatchObject({ type: 'text' });
    expect(rowOf('user.a != null', [0])).toMatchObject({ type: 'unknown' });
  });

  it('reports ignore case for a foldable test only', () => {
    expect(rowOf('String.toLowerCase(user.a) == "x"', [0])).toMatchObject({ ignoreCase: 'on' });
    expect(rowOf('user.a == "x"', [0])).toMatchObject({ ignoreCase: 'off' });
    expect(rowOf('user.a > 3', [0])).not.toHaveProperty('ignoreCase');
  });
});

describe('projectSentence — values', () => {
  const subjectOf = (text: string) => {
    const row = rowOf(text, [0]);
    if (row.kind !== 'condition') throw new Error(row.kind);
    return row.subject;
  };

  it('reads a chain of steps innermost first, its lower-case step an ordinary step', () => {
    expect(
      subjectOf('String.toLowerCase(String.substringAfter(user.email, "@")) == "x"'),
    ).toMatchObject({
      kind: 'chain',
      path: [0, 0],
      base: { kind: 'attribute', path: [0, 0, 0, 0], attribute: 'email' },
      steps: [
        { id: 'partAfter', path: [0, 0, 0], args: [{ kind: 'literal', value: '@' }] },
        { id: 'lowerCase', path: [0, 0], args: [] },
      ],
    });
  });

  it('reads item from an index or Arrays.get, on any base', () => {
    expect(subjectOf('user.roles[0] == "admin"')).toMatchObject({
      kind: 'chain',
      steps: [{ id: 'item', fn: 'index', args: [{ kind: 'literal', value: 0 }] }],
    });
    expect(subjectOf('String.toLowerCase(user.a + user.b) == "x"')).toMatchObject({
      kind: 'chain',
      base: { kind: 'joined' },
    });
  });

  it('reads joined text, String.join with its separator, a fallback, a list and a choice', () => {
    expect(subjectOf('user.a + " " + user.b == "x"')).toMatchObject({
      kind: 'joined',
      parts: [{}, {}, {}],
    });
    expect(subjectOf('String.join(",", user.a, user.b) == "x"')).toMatchObject({
      kind: 'joined',
      separator: { kind: 'literal', value: ',' },
      parts: [{ kind: 'attribute' }, { kind: 'attribute' }],
    });
    expect(subjectOf('(user.a ?: user.b) == "x"')).toMatchObject({ kind: 'fallback' });
    expect(subjectOf('(user.n > 3 ? "a" : "b") == "a"')).toMatchObject({
      kind: 'choice',
      test: { kind: 'group', implicit: true, children: [{ kind: 'condition', operator: 'gt' }] },
    });
  });

  it('says whether the schema knows an attribute, and claims nothing without one', () => {
    const known = (_source: string, path: string) => path === 'department';
    const read = (text: string) => {
      const sentence = sentenceOf(text, 'groupRule', undefined, { known });
      if (sentence.shape !== 'condition') throw new Error(sentence.shape);
      return sentence.root.children[0];
    };
    expect(read('user.department == "x"')).toMatchObject({ subject: { standing: 'known' } });
    expect(read('user.jobTitle == "x"')).toMatchObject({ subject: { standing: 'unknown' } });
    expect(rowOf('user.jobTitle == "x"', [0])).toMatchObject({
      subject: { standing: 'unchecked' },
    });
  });
});

describe('projectSentence — surfaces', () => {
  it('reads a value surface’s ternary as a condition and its two values', () => {
    expect(
      sentenceOf(
        'user.department == "Engineering" ? user.firstName + "." + user.lastName : appuser.username ?: user.email',
        'profileMapping',
      ),
    ).toMatchObject({
      shape: 'conditional-value',
      condition: { implicit: true, children: [{ kind: 'condition', operator: 'is', path: [0] }] },
      use: { kind: 'joined', path: [1] },
      otherwise: { kind: 'fallback', path: [2] },
    });
  });

  it('reads any other value surface root as a value, and an empty one as empty', () => {
    expect(sentenceOf('user.login', 'profileMapping')).toMatchObject({
      shape: 'value',
      value: { kind: 'attribute' },
    });
    expect(sentenceOf('', 'profileMapping')).toEqual({
      shape: 'value',
      value: { kind: 'empty', path: [] },
    });
  });

  it('keeps text that does not parse as one span', () => {
    expect(sentenceOf('user.department ==')).toMatchObject({
      shape: 'unparseable',
      kept: { span: [0, 18], reason: 'unparseable' },
    });
  });
});
