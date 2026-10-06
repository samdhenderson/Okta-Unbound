/**
 * Tests for the tree printer: the canonical form, where parentheses go, what
 * it refuses — and, over seeded random trees up to depth 5, that every print
 * parses back to the draft and evaluates as the draft does.
 */
import { describe, expect, it, vi } from 'vitest';

// The evaluator logs a reason code per unevaluable answer; the random trees earn many.
vi.mock('../../../utils/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { randomBoolean, randomConcatCondition } from '../../../../test/factories/randomDraft';
import {
  corpusGroupsFor,
  ruleCorpusExpressions,
  ruleCorpusUsers,
} from '../../../../test/factories/ruleCorpus';
import { seededRandom } from '../../../../test/factories/seededRandom';
import { astOf, outcomesOf, outcomesOfText } from '../../../../test/factories/treeIntent';
import { createDoc } from '../document';
import { matchesDraft, type DraftNode } from './draft';
import { printNode } from './print';
import { projectTree } from './project';

const lit = (value: string | number | boolean | null): DraftNode => ({ kind: 'literal', value });
const attr = (path: string): DraftNode => ({ kind: 'attribute', source: 'user', path });
const eq = (left: DraftNode, right: DraftNode): DraftNode => ({
  kind: 'compare',
  operator: 'eq',
  left,
  right,
});
const group = (connective: 'all' | 'any', ...children: DraftNode[]): DraftNode => ({
  kind: 'group',
  connective,
  children,
});
const text = (draft: DraftNode): string => {
  const printed = printNode(draft, 'groupRule');
  if (!printed.ok) throw new Error(`refused: ${printed.reason}`);
  return printed.text;
};

describe('printNode — canonical form', () => {
  it('writes every kind', () => {
    expect(text(eq(attr('department'), lit('Engineering')))).toBe(
      'user.department == "Engineering"',
    );
    expect(text(eq(attr('cost center'), lit("O'Brien")))).toBe(`user["cost center"] == "O'Brien"`);
    expect(text(eq(lit('say "hi"'), lit(-5)))).toBe(`'say "hi"' == -5`);
    expect(
      text({
        kind: 'call',
        callee: 'Arrays.contains',
        args: [{ kind: 'list', items: [lit('a'), lit(1)] }, attr('x')],
      }),
    ).toBe('Arrays.contains({"a", 1}, user.x)');
    expect(text(eq({ kind: 'attribute', source: 'user', internal: 'status' }, lit('ACTIVE')))).toBe(
      'user.getInternalProperty("status") == "ACTIVE"',
    );
    expect(
      text({ kind: 'conditional', test: attr('a'), consequent: lit(true), alternate: lit(null) }),
    ).toBe('user.a ? true : null');
    expect(text({ kind: 'text', text: '  user.a + 1 == 3 ' })).toBe('user.a + 1 == 3');
  });

  it('writes a list in braces, Okta’s list literal, and reads it back as one', () => {
    const draft: DraftNode = {
      kind: 'call',
      callee: 'Arrays.contains',
      args: [{ kind: 'list', items: [lit('a'), { kind: 'list', items: [] }] }, attr('x')],
    };
    const printed = text(draft);
    expect(printed).toBe('Arrays.contains({"a", {}}, user.x)');
    const tree = projectTree(createDoc(printed), 'groupRule');
    expect(matchesDraft(tree, printed, draft, 'groupRule')).toBe(true);
    expect(tree).toMatchObject({
      children: [{ args: [{ kind: 'list', brace: true }, { kind: 'attribute' }] }],
    });
  });

  it('writes an index after its list, parenthesising a list read that is not an atom', () => {
    const roles: DraftNode = { kind: 'index', target: attr('roles'), position: lit(0) };
    expect(text(eq(roles, lit('admin')))).toBe('user.roles[0] == "admin"');
    const fromList: DraftNode = {
      kind: 'index',
      target: { kind: 'list', items: [lit('a'), lit('b')] },
      position: lit(1),
    };
    expect(text(eq(fromList, attr('x')))).toBe('{"a", "b"}[1] == user.x');
    const fromText: DraftNode = {
      kind: 'index',
      target: { kind: 'text', text: 'user.isA ? user.roles : user.teams' },
      position: lit(0),
    };
    expect(text(eq(fromText, lit('x')))).toBe('(user.isA ? user.roles : user.teams)[0] == "x"');
  });

  it('reads every index it prints back as the same index', () => {
    const drafts: DraftNode[] = [
      { kind: 'index', target: attr('roles'), position: lit(3) },
      { kind: 'index', target: attr('cost center'), position: lit(-1) },
      {
        kind: 'index',
        target: { kind: 'index', target: attr('nested'), position: lit(0) },
        position: lit(1),
      },
      {
        kind: 'index',
        target: { kind: 'call', callee: 'Arrays.add', args: [attr('roles'), lit('x')] },
        position: lit(0),
      },
    ];
    for (const draft of drafts) {
      const printed = text(eq(draft, lit('v')));
      const tree = projectTree(createDoc(printed), 'groupRule');
      expect(matchesDraft(tree, printed, eq(draft, lit('v')), 'groupRule'), printed).toBe(true);
    }
  });

  it('refuses an index whose position does not read back as a number', () => {
    expect(
      printNode(
        eq({ kind: 'index', target: attr('roles'), position: lit('0') }, lit('x')),
        'groupRule',
      ),
    ).toEqual({ ok: false, reason: 'no-round-trip' });
  });

  it('writes an Elvis, parenthesised where a comparison or another Elvis needs it', () => {
    const elvis = (value: DraftNode, fallback: DraftNode): DraftNode => ({
      kind: 'elvis',
      value,
      fallback,
    });
    const cases: [DraftNode, string][] = [
      [eq(elvis(attr('a'), lit('x')), lit('y')), '(user.a ?: "x") == "y"'],
      [elvis(attr('a'), elvis(attr('b'), lit(true))), 'user.a ?: (user.b ?: true)'],
      [elvis(elvis(attr('a'), attr('b')), lit(true)), '(user.a ?: user.b) ?: true'],
      [
        {
          kind: 'call',
          callee: 'Arrays.contains',
          args: [elvis(attr('roles'), { kind: 'list', items: [] }), lit('x')],
        },
        'Arrays.contains(user.roles ?: {}, "x")',
      ],
      [group('all', elvis(attr('a'), lit(false)), attr('b')), '(user.a ?: false) && user.b'],
    ];
    for (const [draft, expected] of cases) {
      expect(text(draft)).toBe(expected);
      const tree = projectTree(createDoc(expected), 'groupRule');
      expect(matchesDraft(tree, expected, draft, 'groupRule'), expected).toBe(true);
    }
  });

  it('nests functions three deep', () => {
    const draft = eq(
      {
        kind: 'call',
        callee: 'String.toLowerCase',
        args: [
          {
            kind: 'call',
            callee: 'String.append',
            args: [
              { kind: 'call', callee: 'String.substringBefore', args: [attr('email'), lit('@')] },
              lit('x'),
            ],
          },
        ],
      },
      lit('abcx'),
    );
    expect(text(draft)).toBe(
      'String.toLowerCase(String.append(String.substringBefore(user.email, "@"), "x")) == "abcx"',
    );
  });

  it('parenthesises only where precedence needs it', () => {
    const a = eq(attr('a'), lit(1));
    const b = eq(attr('b'), lit(2));
    const c = eq(attr('c'), lit(3));
    expect(text(group('all', a, group('any', b, c)))).toBe(
      'user.a == 1 && (user.b == 2 || user.c == 3)',
    );
    expect(text(group('any', a, group('all', b, c)))).toBe(
      'user.a == 1 || user.b == 2 && user.c == 3',
    );
    expect(text(group('all', a, group('all', b, c)))).toBe(
      'user.a == 1 && (user.b == 2 && user.c == 3)',
    );
    expect(text({ kind: 'not', operand: group('all', a, b) })).toBe(
      '!(user.a == 1 && user.b == 2)',
    );
    expect(text({ kind: 'not', operand: { kind: 'not', operand: attr('x') } })).toBe('!!user.x');
    expect(text(eq(group('any', a, b), lit(true)))).toBe('(user.a == 1 || user.b == 2) == true');
    expect(
      text(group('all', a, { kind: 'conditional', test: b, consequent: c, alternate: lit(false) })),
    ).toBe('user.a == 1 && (user.b == 2 ? user.c == 3 : false)');
  });

  it('writes text joined with +, parenthesising only a part that needs it', () => {
    const join = (...parts: DraftNode[]): DraftNode => ({ kind: 'concat', parts });
    expect(text(eq(join(attr('firstName'), lit(' '), attr('lastName')), lit('Ann Lee')))).toBe(
      'user.firstName + " " + user.lastName == "Ann Lee"',
    );
    expect(text(eq(join(attr('a'), join(lit('-'), attr('b'))), lit('x')))).toBe(
      'user.a + ("-" + user.b) == "x"',
    );
    expect(text(eq(join(join(attr('a'), lit('-')), attr('b')), lit('x')))).toBe(
      '(user.a + "-") + user.b == "x"',
    );
    expect(
      text(
        eq(
          join(attr('a'), {
            kind: 'conditional',
            test: attr('b'),
            consequent: lit('y'),
            alternate: lit('n'),
          }),
          lit('x'),
        ),
      ),
    ).toBe('user.a + (user.b ? "y" : "n") == "x"');
    expect(
      text(
        eq(
          { kind: 'call', callee: 'String.toLowerCase', args: [join(attr('a'), attr('b'))] },
          lit('x'),
        ),
      ),
    ).toBe('String.toLowerCase(user.a + user.b) == "x"');
  });

  it('writes a value surface’s other sources', () => {
    const draft: DraftNode = {
      kind: 'call',
      callee: 'String.append',
      args: [{ kind: 'attribute', source: 'appuser', path: 'email' }, lit('x')],
    };
    expect(printNode(draft, 'profileMapping')).toEqual({
      ok: true,
      text: 'String.append(appuser.email, "x")',
    });
  });
});

describe('printNode — refusals', () => {
  it.each<[DraftNode, string]>([
    [lit('a"b\'c'), 'both-quotes'],
    [lit(Number.NaN), 'non-finite'],
    [lit(-0), 'negative-zero'],
    [group('all', lit(true)), 'group-too-small'],
    [{ kind: 'concat', parts: [attr('a')] }, 'concat-too-small'],
    [eq({ kind: 'concat', parts: [attr('a'), lit(1)] }, lit('a1')), 'no-round-trip'],
    [{ kind: 'call', callee: 'a.b.c', args: [] }, 'bad-callee'],
    [{ kind: 'attribute', source: 'app', path: 'name' }, 'source-not-offered'],
    [{ kind: 'attribute', source: 'user', internal: 'id' }, 'unknown-internal-property'],
    [{ kind: 'text', text: 'user.a ==' }, 'text-unparseable'],
    [{ kind: 'call', callee: 'frobnicate', args: [] }, 'no-round-trip'],
  ])('refuses %j as %s', (draft, reason) => {
    expect(printNode(draft, 'groupRule')).toEqual({ ok: false, reason });
  });
});

describe('printNode — random round trip', () => {
  const corpus = ruleCorpusExpressions();
  const subjects = ruleCorpusUsers.slice(0, 12).map((user) => ({
    user,
    groups: corpusGroupsFor(user, [
      ...corpus,
      'isMemberOfAnyGroup("00gFAKE00000000000A1", "Engineering")',
    ]),
  }));

  it('prints 300 seeded trees up to depth 5 that parse back equal and evaluate the same', () => {
    let deep = 0;
    let decided = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const draft = randomBoolean(seededRandom(seed), 5);
      const printed = printNode(draft, 'groupRule');
      expect(printed.ok, `seed ${seed}: ${printed.ok ? '' : printed.reason}`).toBe(true);
      if (!printed.ok) continue;
      const tree = projectTree(createDoc(printed.text), 'groupRule');
      expect(matchesDraft(tree, printed.text, draft, 'groupRule'), `seed ${seed}`).toBe(true);
      const outcomes = outcomesOfText(printed.text, subjects);
      expect(outcomes, `seed ${seed}: ${printed.text}`).toEqual(outcomesOf(astOf(draft), subjects));
      decided += outcomes.filter((o) => o === 'match' || o === 'no-match').length;
      if (printed.text.length > 200) deep++;
    }
    expect(deep).toBeGreaterThan(20);
    expect(decided).toBeGreaterThan(300);
  });

  it('prints 200 seeded comparisons of joined text that parse back equal and evaluate the same', () => {
    let decided = 0;
    let nested = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const draft = randomConcatCondition(seededRandom(seed), 4);
      const printed = printNode(draft, 'groupRule');
      expect(printed.ok, `seed ${seed}: ${printed.ok ? '' : printed.reason}`).toBe(true);
      if (!printed.ok) continue;
      const tree = projectTree(createDoc(printed.text), 'groupRule');
      expect(matchesDraft(tree, printed.text, draft, 'groupRule'), `seed ${seed}`).toBe(true);
      const outcomes = outcomesOfText(printed.text, subjects);
      expect(outcomes, `seed ${seed}: ${printed.text}`).toEqual(outcomesOf(astOf(draft), subjects));
      decided += outcomes.filter((o) => o === 'match' || o === 'no-match').length;
      if (printed.text.includes('+ (')) nested++;
    }
    expect(decided).toBeGreaterThan(200);
    expect(nested).toBeGreaterThan(10);
  });
});
