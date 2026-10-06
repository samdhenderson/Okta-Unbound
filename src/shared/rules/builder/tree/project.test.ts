/**
 * Tests for the expression tree projection: what each node kind reads, the
 * reason every island carries, type inference, paths — and, over the fixture
 * corpus, that projection is total and every node's span re-slices and
 * re-parses to an equal node.
 */
import { describe, expect, it } from 'vitest';
import { ruleCorpusExpressions } from '../../../../test/factories/ruleCorpus';
import { projectAlone, shapeOf } from '../../../../test/factories/treeShape';
import type { OktaUserProfileSchema } from '../../../schemas/okta';
import { createDoc, sliceOf } from '../document';
import { allNodes, childrenOf, locateNode, nodeAt } from './navigate';
import { projectTree } from './project';
import { userProfileTypes } from './schema';
import type { AttributeTypeLookup, GroupNode, TreeNode } from './types';

const tree = (source: string): TreeNode => projectTree(createDoc(source), 'groupRule');
const kinds = (node: TreeNode): unknown =>
  node.kind === 'island'
    ? `island:${node.reason}`
    : childrenOf(node).length === 0
      ? node.kind
      : { [node.kind]: childrenOf(node).map(kinds) };

const SCHEMA: AttributeTypeLookup = (source, path) =>
  source === 'user'
    ? ({ email: 'string', headcount: 'number', isContractor: 'boolean', roles: 'array' } as const)[
        path
      ]
    : undefined;

describe('projectTree — node kinds', () => {
  it('wraps a single clause in an implicit ALL group, and an empty source in an empty one', () => {
    const root = tree('user.a == 1') as GroupNode;
    expect(root).toMatchObject({ kind: 'group', implicit: true, connective: 'all' });
    expect(root.children).toHaveLength(1);
    expect(tree('   ')).toMatchObject({ kind: 'group', implicit: true, children: [] });
  });

  it('flattens a chain only within one parenthesis level, keeping every connective token', () => {
    const source = 'user.a == 1 and user.b == 2 && (user.c == 3 && user.d == 4)';
    const root = tree(source) as GroupNode;
    expect(kinds(root)).toEqual({
      group: [
        { compare: ['attribute', 'literal'] },
        { compare: ['attribute', 'literal'] },
        { group: [{ compare: ['attribute', 'literal'] }, { compare: ['attribute', 'literal'] }] },
      ],
    });
    expect(root.tokens.map((span) => source.slice(...span))).toEqual(['and', '&&']);
    expect(sliceOf(createDoc(source), root.children[2].span)).toBe('(user.c == 3 && user.d == 4)');
  });

  it('reads a negation, its token, and a negative number as one literal', () => {
    const source = 'not user.isContractor || user.floor < -2';
    const root = tree(source) as GroupNode;
    expect(root.children[0]).toMatchObject({ kind: 'not', token: [0, 3] });
    expect(nodeAt(root, [1, 1])).toMatchObject({ kind: 'literal', value: -2, raw: '-2' });
  });

  it('reads a comparison either way round, with any value node on each side', () => {
    expect(kinds(projectAlone('"x" eq String.toLowerCase(user.a)'))).toEqual({
      compare: ['literal', { call: ['attribute'] }],
    });
    expect(projectAlone('user.a === 1')).toMatchObject({ kind: 'compare', operator: 'eq' });
    expect(projectAlone('user.firstName == user.lastName')).toMatchObject({
      left: { kind: 'attribute', path: 'firstName' },
      right: { kind: 'attribute', path: 'lastName' },
    });
  });

  it('reads calls by catalog name with a role, nesting freely', () => {
    expect(projectAlone('String.append(user.a, "x")')).toMatchObject({
      kind: 'call',
      name: 'String.append',
      role: 'value',
      type: 'string',
    });
    expect(projectAlone('isMemberOfAnyGroup("00gFAKE1", "00gFAKE2")')).toMatchObject({
      kind: 'call',
      role: 'test',
      type: 'boolean',
    });
    expect(projectAlone('Time.now() == 1')).toMatchObject({
      left: {
        kind: 'call',
        name: 'Time.*',
        callee: 'Time.now',
        refused: 'okta-rejects-in-group-rule',
      },
    });
  });

  it('reads both attribute spellings and the internal status property', () => {
    expect(projectAlone('user["cost center"]')).toMatchObject({
      kind: 'attribute',
      source: 'user',
      path: 'cost center',
    });
    expect(projectAlone('user.getInternalProperty("status") == "ACTIVE"')).toMatchObject({
      left: { kind: 'attribute', source: 'user', internal: 'status', type: 'unknown' },
    });
  });

  it('reads lists and ternaries', () => {
    expect(kinds(projectAlone('Arrays.contains(["a", "b"], user.a)'))).toEqual({
      call: [{ list: ['literal', 'literal'] }, 'attribute'],
    });
    expect(projectAlone('user.a > 3 ? "x" : "y"')).toMatchObject({
      kind: 'conditional',
      type: 'string',
    });
  });

  it('reads a brace list as a list and records which bracket was written', () => {
    expect(kinds(projectAlone('Arrays.contains({"a", {1}}, user.a)'))).toEqual({
      call: [{ list: ['literal', { list: ['literal'] }] }, 'attribute'],
    });
    expect(projectAlone('Arrays.contains({"a"}, user.a)')).toMatchObject({
      args: [{ kind: 'list', brace: true, type: 'array' }, { kind: 'attribute' }],
    });
    expect(projectAlone('Arrays.contains(["a"], user.a)')).toMatchObject({
      args: [{ kind: 'list', brace: false }, { kind: 'attribute' }],
    });
    expect(projectAlone('Arrays.isEmpty({})')).toMatchObject({
      args: [{ kind: 'list', brace: true, items: [] }],
    });
  });

  it('reads an index by a number literal as an index node', () => {
    expect(projectAlone('user.roles[0] == "a"')).toMatchObject({
      kind: 'compare',
      left: {
        kind: 'index',
        target: { kind: 'attribute', path: 'roles' },
        position: { kind: 'literal', value: 0 },
        type: 'unknown',
      },
    });
    expect(projectAlone('{"a", "b"}[-1]')).toMatchObject({
      kind: 'index',
      target: { kind: 'list', brace: true },
      position: { kind: 'literal', value: -1, raw: '-1' },
      type: 'string',
    });
    expect(projectAlone('Arrays.add(user.roles, "x")[0]')).toMatchObject({
      kind: 'index',
      target: { kind: 'call', name: 'Arrays.add' },
    });
  });

  it('reads ?: as an Elvis node typed by its sides when they agree', () => {
    expect(projectAlone('(user.a ?: "x") == "y"')).toMatchObject({
      kind: 'compare',
      left: {
        kind: 'elvis',
        value: { kind: 'attribute', path: 'a' },
        fallback: { kind: 'literal', value: 'x' },
        type: 'unknown',
      },
    });
    expect(projectAlone('"a" ?: "b"')).toMatchObject({ kind: 'elvis', type: 'string' });
  });

  it('names the deprecated matches operator rather than calling it a sequence', () => {
    expect(projectAlone('user.title matches "^Eng"')).toMatchObject({
      kind: 'island',
      reason: 'matches-operator',
    });
    // jsep reads the whole text as one sequence, so the whole text is the island.
    expect(projectAlone('user.a == "x" && user.title matches "^Eng"')).toMatchObject({
      kind: 'island',
      reason: 'matches-operator',
      span: [0, 42],
    });
    expect(projectAlone('user.a user.b')).toMatchObject({ kind: 'island', reason: 'sequence' });
  });

  it('keeps a source read by position or by a non-number key as it was', () => {
    expect(projectAlone('user[0]')).toMatchObject({ kind: 'island', reason: 'unsupported-member' });
    expect(projectAlone('user.roles["x"]')).toMatchObject({
      kind: 'island',
      reason: 'unsupported-member',
    });
    expect(projectAlone('user["cost center"]')).toMatchObject({ kind: 'attribute' });
  });

  it('reads a + chain of text as one concatenation, flattened within one parenthesis level', () => {
    const source = 'user.firstName + " " + user.lastName == "Ann Lee"';
    const concat = nodeAt(tree(source), [0, 0]);
    expect(concat).toMatchObject({ kind: 'concat', type: 'string' });
    expect(kinds(concat as TreeNode)).toEqual({ concat: ['attribute', 'literal', 'attribute'] });
    if (concat?.kind !== 'concat') throw new Error('not a concat');
    expect(concat.tokens.map((span) => source.slice(...span))).toEqual(['+', '+']);
    expect(kinds(projectAlone('(user.a + "-") + user.b'))).toEqual({
      concat: [{ concat: ['attribute', 'literal'] }, 'attribute'],
    });
    expect(kinds(projectAlone('user.a + ("-" + user.b)'))).toEqual({
      concat: ['attribute', { concat: ['literal', 'attribute'] }],
    });
    expect(kinds(projectAlone('String.toLowerCase(user.a + user.b) == "x"'))).toEqual({
      compare: [{ call: [{ concat: ['attribute', 'attribute'] }] }, 'literal'],
    });
  });

  it('keeps an untyped attribute as a part, and a part known not to be text as arithmetic', () => {
    expect(projectAlone('user.headcount + "x"').kind).toBe('concat');
    expect(projectAlone('user.headcount + "x"', 'groupRule', SCHEMA)).toMatchObject({
      kind: 'island',
      reason: 'arithmetic',
    });
    expect(projectAlone('user.email + "x"', 'groupRule', SCHEMA).kind).toBe('concat');
    expect(projectAlone('String.len(user.a) + "x"')).toMatchObject({ reason: 'arithmetic' });
    expect(projectAlone('(user.a == "x") + "y"')).toMatchObject({ reason: 'arithmetic' });
  });

  it('projects a value surface without the implicit group, reading its extra sources', () => {
    const root = projectTree(
      createDoc('String.append(appuser.email, source.login)'),
      'profileMapping',
    );
    expect(kinds(root)).toEqual({ call: ['attribute', 'attribute'] });
    expect(projectTree(createDoc(''), 'profileMapping')).toMatchObject({
      kind: 'island',
      reason: 'empty',
    });
  });
});

describe('projectTree — islands', () => {
  it.each([
    ['user.department ==', 'unparseable'],
    ['foo', 'unknown-identifier'],
    ['this', 'unknown-identifier'],
    ['frobnicate(user.a)', 'unknown-function'],
    ['user.foo("x")', 'unknown-function'],
    ['user.getInternalProperty("id")', 'unknown-internal-property'],
    ['app.name == "x"', 'outside-sources'],
    ['session.x', 'outside-sources'],
    ['user.a.b', 'unsupported-member'],
    ['user[1]', 'unsupported-member'],
    ['user?.a', 'unsupported-member'],
    ['(user.a, user.b)', 'sequence'],
    ['user.a + 1 == 3', 'arithmetic'],
    ['user.a + true == "x"', 'arithmetic'],
    ['user.a + null == "x"', 'arithmetic'],
    ['user.a + ["x"] == "x"', 'arithmetic'],
    ['user.a - user.b + user.c == "x"', 'arithmetic'],
    ['user.a + user.b * 2 == "x"', 'arithmetic'],
    ['-user.a', 'arithmetic'],
    ['[1,,2]', 'other-syntax'],
  ])('%s is an island %s', (source, reason) => {
    const islands = allNodes(tree(source))
      .map(({ node }) => node)
      .filter((node) => node.kind === 'island');
    expect(islands.map((node) => (node.kind === 'island' ? node.reason : null))).toEqual([reason]);
  });

  it('covers the whole source with one island when it does not parse', () => {
    expect(tree(' user.a == ')).toEqual({
      kind: 'island',
      reason: 'unparseable',
      type: 'unknown',
      span: [0, 11],
      inner: [0, 11],
    });
  });
});

describe('projectTree — types', () => {
  it('reads attribute types from the schema, and only from it', () => {
    expect(projectAlone('user.headcount', 'groupRule', SCHEMA).type).toBe('number');
    expect(projectAlone('user.headcount').type).toBe('unknown');
    expect(projectAlone('user.nickname', 'groupRule', SCHEMA).type).toBe('unknown');
  });

  it('reads call types from the catalog and literal types from the value', () => {
    expect(projectAlone('String.len(user.a)').type).toBe('number');
    expect(projectAlone('Arrays.size(user.roles)').type).toBe('number');
    expect(projectAlone('null').type).toBe('unknown');
    expect(projectAlone('true').type).toBe('boolean');
    expect(projectAlone('user.a ? 1 : "x"').type).toBe('unknown');
  });

  it('builds a lookup from the default user-profile schema', () => {
    const schema: OktaUserProfileSchema = {
      definitions: {
        base: { properties: { login: { type: 'string' } } },
        custom: { properties: { level: { type: 'integer' }, meta: { type: 'object' } } },
      },
    } as OktaUserProfileSchema;
    const types = userProfileTypes(schema);
    expect([types('user', 'login'), types('user', 'level'), types('user', 'meta')]).toEqual([
      'string',
      'number',
      undefined,
    ]);
    expect(types('appuser', 'login')).toBeUndefined();
  });
});

describe('projectTree — depth', () => {
  it('nests groups six deep with no islands', () => {
    const source =
      'user.a == 1 && (user.b == 2 || (user.c == 3 && (user.d == 4 || (user.e == 5 && (user.f == 6 || user.g == 7)))))';
    const nodes = allNodes(tree(source));
    expect(nodes.some(({ node }) => node.kind === 'island')).toBe(false);
    expect(nodeAt(tree(source), [1, 1, 1, 1, 1, 1])).toMatchObject({ kind: 'compare' });
  });

  it('nests functions three deep with no islands', () => {
    const source =
      'String.toLowerCase(String.append(String.substringBefore(user.email, "@"), "x")) == "abcx"';
    const root = tree(source);
    expect(allNodes(root).some(({ node }) => node.kind === 'island')).toBe(false);
    expect(nodeAt(root, [0, 0, 0, 0, 0])).toMatchObject({ kind: 'attribute', path: 'email' });
  });
});

describe('paths', () => {
  it('locates a node with its parent and index, and refuses a path that leads nowhere', () => {
    const root = tree('user.a == 1 || !isMemberOfGroup("00gFAKE1")');
    expect(locateNode(root, [1, 0])).toMatchObject({
      node: { kind: 'call' },
      parent: { kind: 'not' },
      index: 0,
    });
    expect(locateNode(root, [])).toMatchObject({ parent: null, index: 0 });
    expect(nodeAt(root, [5])).toBeUndefined();
    expect(nodeAt(root, [0, 0, 0])).toBeUndefined();
  });
});

describe('projectTree — corpus property', () => {
  const corpus = ruleCorpusExpressions();

  it('reads a corpus of real-shaped rules', () => {
    expect(corpus.length).toBeGreaterThan(150);
  });

  it('is total, and every node nests inside its parent, siblings in order', () => {
    for (const source of corpus) {
      const root = tree(source);
      const trimmedStart = source.length - source.trimStart().length;
      if (root.kind === 'island') expect(root.span, source).toEqual([0, source.length]);
      else if (source.trim()) {
        expect(root.span, source).toEqual([trimmedStart, source.trimEnd().length]);
      }
      for (const { node } of allNodes(root)) {
        expect(node.span[0] <= node.inner[0] && node.inner[1] <= node.span[1], source).toBe(true);
        let cursor = node.inner[0];
        for (const child of childrenOf(node)) {
          expect(child.span[0] >= cursor && child.span[1] <= node.inner[1], source).toBe(true);
          cursor = child.span[1];
        }
      }
    }
  });

  it('fills every gap between group children with exactly its connective token', () => {
    for (const source of corpus) {
      for (const { node } of allNodes(tree(source))) {
        if (node.kind !== 'group') continue;
        node.tokens.forEach((token, i) => {
          const gap = source.slice(node.children[i].span[1], node.children[i + 1].span[0]);
          expect(gap.trim(), source).toBe(source.slice(...token));
        });
      }
    }
  });

  it('fills every gap between concatenated parts with exactly one +', () => {
    let gaps = 0;
    for (const source of corpus) {
      for (const { node } of allNodes(tree(source))) {
        if (node.kind !== 'concat') continue;
        node.tokens.forEach((token, i) => {
          const gap = source.slice(node.parts[i].span[1], node.parts[i + 1].span[0]);
          expect(gap.trim(), source).toBe('+');
          expect(source.slice(...token), source).toBe('+');
          gaps++;
        });
      }
    }
    expect(gaps).toBeGreaterThan(10);
  });

  it('re-slices and re-parses every node to an equal node', () => {
    let checked = 0;
    for (const source of corpus) {
      const root = tree(source);
      if (root.kind === 'island' && root.reason === 'unparseable') continue;
      for (const { node } of allNodes(root)) {
        if (node.kind === 'group' && node.implicit) continue;
        const slice = source.slice(...node.span);
        expect(shapeOf(projectAlone(slice)), `${source}\n  slice: ${slice}`).toEqual(shapeOf(node));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('exercises every node kind', () => {
    const seen = new Set<string>();
    for (const source of corpus) for (const { node } of allNodes(tree(source))) seen.add(node.kind);
    for (const kind of [
      'attribute',
      'call',
      'compare',
      'concat',
      'conditional',
      'group',
      'island',
    ]) {
      expect(seen.has(kind), kind).toBe(true);
    }
    for (const kind of ['literal', 'not']) expect(seen.has(kind), kind).toBe(true);
  });
});
