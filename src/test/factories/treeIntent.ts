/**
 * @module test/factories/treeIntent
 * @description Test helpers for the expression tree's edits: a projected tree as an editable
 * intent (a draft whose paths mirror the tree's), path operations over it, and its conversion to
 * a jsep AST.
 *
 * @remarks
 * - The AST lets the evaluator answer for the intended tree directly, without going through the
 *   printer under test.
 */

import type jsep from 'jsep';
import {
  COMPARISON_SYMBOL,
  CONCAT_SYMBOL,
  CONNECTIVE_TOKEN,
} from '../../shared/rules/builder/tree/precedence';
import type { DraftNode } from '../../shared/rules/builder/tree/draft';
import type { NodePath, TreeNode } from '../../shared/rules/builder/tree/types';
import { parseRuleSource } from '../../shared/rules/ruleParser';
import {
  evaluateParsedRule,
  type RuleGroupContext,
  type RuleMatchOutcome,
} from '../../shared/ruleEvaluator';
import type { OktaUser } from '../../shared/types';

/**
 * List intents read off a square-bracket list (`[a, b]`). The printer writes
 * every list it builds in braces, but an edit that leaves such a list alone
 * keeps its square brackets, so its AST must keep them too. The evaluator
 * declines a square-bracket list and answers for a braced one.
 */
const squareLists = new WeakSet<DraftNode>();

/**
 * A projected tree as a draft with the same paths: the implicit root group
 * stays a group (of one or none), and an island is its text.
 *
 * @param node - A projected node.
 * @param source - The text it was projected from.
 * @returns The intent.
 */
export function intentOf(node: TreeNode, source: string): DraftNode {
  const of = (child: TreeNode): DraftNode => intentOf(child, source);
  switch (node.kind) {
    case 'group':
      return { kind: 'group', connective: node.connective, children: node.children.map(of) };
    case 'not':
      return { kind: 'not', operand: of(node.operand) };
    case 'compare':
      return {
        kind: 'compare',
        operator: node.operator,
        left: of(node.left),
        right: of(node.right),
      };
    case 'call':
      return { kind: 'call', callee: node.callee, args: node.args.map(of) };
    case 'concat':
      return { kind: 'concat', parts: node.parts.map(of) };
    case 'attribute':
      return node.internal !== undefined
        ? { kind: 'attribute', source: node.source, internal: node.internal }
        : { kind: 'attribute', source: node.source, path: node.path };
    case 'literal':
      return { kind: 'literal', value: node.value };
    case 'list': {
      const list: DraftNode = { kind: 'list', items: node.items.map(of) };
      if (!node.brace) squareLists.add(list);
      return list;
    }
    case 'conditional':
      return {
        kind: 'conditional',
        test: of(node.test),
        consequent: of(node.consequent),
        alternate: of(node.alternate),
      };
    case 'index':
      return { kind: 'index', target: of(node.target), position: of(node.position) };
    case 'elvis':
      return { kind: 'elvis', value: of(node.value), fallback: of(node.fallback) };
    case 'island':
      return { kind: 'text', text: source.slice(node.span[0], node.span[1]) };
  }
}

/** A draft's children, in tree path order. */
export function intentChildren(draft: DraftNode): readonly DraftNode[] {
  switch (draft.kind) {
    case 'group':
      return draft.children;
    case 'list':
      return draft.items;
    case 'call':
      return draft.args;
    case 'concat':
      return draft.parts;
    case 'not':
      return [draft.operand];
    case 'compare':
      return [draft.left, draft.right];
    case 'conditional':
      return [draft.test, draft.consequent, draft.alternate];
    case 'index':
      return [draft.target, draft.position];
    case 'elvis':
      return [draft.value, draft.fallback];
    default:
      return [];
  }
}

/** A draft with its children replaced, in path order. */
function withChildren(draft: DraftNode, kids: readonly DraftNode[]): DraftNode {
  switch (draft.kind) {
    case 'group':
      return { ...draft, children: kids };
    case 'list': {
      const list: DraftNode = { ...draft, items: kids };
      if (squareLists.has(draft)) squareLists.add(list);
      return list;
    }
    case 'call':
      return { ...draft, args: kids };
    case 'concat':
      return { ...draft, parts: kids };
    case 'not':
      return { ...draft, operand: kids[0] };
    case 'compare':
      return { ...draft, left: kids[0], right: kids[1] };
    case 'conditional':
      return { ...draft, test: kids[0], consequent: kids[1], alternate: kids[2] };
    case 'index':
      return { ...draft, target: kids[0], position: kids[1] };
    case 'elvis':
      return { ...draft, value: kids[0], fallback: kids[1] };
    default:
      return draft;
  }
}

/**
 * The intent with the node at a path rewritten.
 *
 * @param draft - The root intent.
 * @param path - The node's path.
 * @param rewrite - What the node becomes.
 * @returns The new root.
 */
export function rewriteAt(
  draft: DraftNode,
  path: NodePath,
  rewrite: (node: DraftNode) => DraftNode,
): DraftNode {
  if (path.length === 0) return rewrite(draft);
  const [head, ...rest] = path;
  const kids = intentChildren(draft).map((kid, i) =>
    i === head ? rewriteAt(kid, rest, rewrite) : kid,
  );
  return withChildren(draft, kids);
}

/**
 * The intent with a node's children rewritten.
 *
 * @param draft - The root intent.
 * @param path - The parent's path.
 * @param rewrite - The parent's new children.
 * @returns The new root.
 */
export function rewriteChildren(
  draft: DraftNode,
  path: NodePath,
  rewrite: (kids: readonly DraftNode[]) => readonly DraftNode[],
): DraftNode {
  return rewriteAt(draft, path, (node) => withChildren(node, rewrite(intentChildren(node))));
}

/** The intent node at a path. */
export function intentAt(draft: DraftNode, path: NodePath): DraftNode {
  return path.reduce<DraftNode>((node, i) => intentChildren(node)[i], draft);
}

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const identifier = (name: string): jsep.Identifier => ({ type: 'Identifier', name });
const literal = (value: string | number | boolean | null): jsep.Literal => ({
  type: 'Literal',
  value,
  raw: JSON.stringify(value),
});

/**
 * The jsep AST an intent stands for. A group of one is its child; a group of
 * none is `null` (an empty condition). A concatenation of one is its part, which
 * is what removing a part from a two-part concatenation leaves.
 *
 * @param draft - The intent.
 * @returns The AST, or `null`.
 */
export function astOf(draft: DraftNode): jsep.Expression | null {
  const of = (child: DraftNode): jsep.Expression => {
    const ast = astOf(child);
    if (!ast) throw new Error('treeIntent: an empty group in a value slot');
    return ast;
  };
  switch (draft.kind) {
    case 'group': {
      const kids = draft.children.map(of);
      if (kids.length === 0) return null;
      return kids.reduce((left, right) => ({
        type: 'BinaryExpression',
        operator: CONNECTIVE_TOKEN[draft.connective],
        left,
        right,
      }));
    }
    case 'concat': {
      const parts = draft.parts.map(of);
      if (parts.length === 0) throw new Error('treeIntent: an empty concatenation');
      return parts.reduce((left, right) => ({
        type: 'BinaryExpression',
        operator: CONCAT_SYMBOL,
        left,
        right,
      }));
    }
    case 'not':
      return { type: 'UnaryExpression', operator: '!', argument: of(draft.operand), prefix: true };
    case 'compare':
      return {
        type: 'BinaryExpression',
        operator: COMPARISON_SYMBOL[draft.operator],
        left: of(draft.left),
        right: of(draft.right),
      };
    case 'call': {
      const [head, name] = draft.callee.split('.');
      const callee: jsep.Expression = name
        ? {
            type: 'MemberExpression',
            computed: false,
            object: identifier(head),
            property: identifier(name),
          }
        : identifier(head);
      return { type: 'CallExpression', callee, arguments: draft.args.map(of) };
    }
    case 'attribute': {
      const object = identifier(draft.source);
      if (draft.internal !== undefined) {
        return {
          type: 'CallExpression',
          callee: {
            type: 'MemberExpression',
            computed: false,
            object,
            property: identifier('getInternalProperty'),
          },
          arguments: [literal(draft.internal)],
        };
      }
      return IDENTIFIER.test(draft.path)
        ? { type: 'MemberExpression', computed: false, object, property: identifier(draft.path) }
        : { type: 'MemberExpression', computed: true, object, property: literal(draft.path) };
    }
    case 'literal':
      return typeof draft.value === 'number' && draft.value < 0
        ? { type: 'UnaryExpression', operator: '-', argument: literal(-draft.value), prefix: true }
        : literal(draft.value);
    case 'list':
      // A list the printer writes is braced, Okta's list literal; one kept as
      // written from square brackets stays square.
      return squareLists.has(draft)
        ? { type: 'ArrayExpression', elements: draft.items.map(of) }
        : { type: 'ArrayExpression', elements: draft.items.map(of), brace: true };
    case 'elvis':
      return { type: 'ElvisExpression', left: of(draft.value), right: of(draft.fallback) };
    case 'index':
      return {
        type: 'MemberExpression',
        computed: true,
        object: of(draft.target),
        property: of(draft.position),
      };
    case 'conditional':
      return {
        type: 'ConditionalExpression',
        test: of(draft.test),
        consequent: of(draft.consequent),
        alternate: of(draft.alternate),
      };
    case 'text': {
      const parsed = parseRuleSource(draft.text);
      if (!parsed.ok) throw new Error('treeIntent: unparseable text');
      return parsed.ast;
    }
  }
}

/** A user to evaluate over, with their complete group list. */
export interface EvaluationSubject {
  readonly user: OktaUser;
  readonly groups: RuleGroupContext;
}

/**
 * Every subject's outcome for an AST (`null`: an empty condition, reported as
 * `empty` for every subject).
 *
 * @param ast - The AST.
 * @param subjects - The users.
 * @returns One outcome per subject.
 */
export function outcomesOf(
  ast: jsep.Expression | null,
  subjects: readonly EvaluationSubject[],
): (RuleMatchOutcome | 'empty')[] {
  return subjects.map(({ user, groups }) =>
    ast ? evaluateParsedRule(ast, { user, groups }).outcome : 'empty',
  );
}

/**
 * Every subject's outcome for a text.
 *
 * @param text - Expression text.
 * @param subjects - The users.
 * @returns One outcome per subject.
 */
export function outcomesOfText(
  text: string,
  subjects: readonly EvaluationSubject[],
): (RuleMatchOutcome | 'empty')[] {
  const parsed = parseRuleSource(text);
  if (!parsed.ok)
    return subjects.map(() => (parsed.reasonCode === 'empty' ? 'empty' : 'unevaluable'));
  return outcomesOf(parsed.ast, subjects);
}
