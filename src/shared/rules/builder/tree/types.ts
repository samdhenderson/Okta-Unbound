/**
 * @module shared/rules/builder/tree/types
 * @description The expression editor's typed tree: the node kinds a parsed
 * expression projects into, each carrying the source span it would replace and
 * the value type it produces.
 *
 * The tree is **not a second model** of the expression. It is read off the
 * spanned parse (`projectTree`), and every edit is a text patch over a node's
 * span followed by a re-parse, so text no edit touches never changes. Nothing
 * here is specific to group rules: a surface (`dialect/catalog`) decides which
 * sources and functions are recognised, and a value-producing surface (a
 * profile mapping) projects through the same kinds.
 *
 * Every string a node carries (a literal value, an attribute path, a callee) is
 * untrusted tenant text: render escaped, never log.
 */

import type { ComparisonOperator } from '../../clauseShape';
import type { CatalogName, RefusalReason, SourceId, ValueType } from '../../dialect/catalog';
import type { Span } from '../../ruleParser';

/**
 * The value type a node produces: a catalog {@link ValueType}, or `unknown`
 * when nothing pins it — an attribute the schema does not type (or no schema
 * was supplied), a `null` literal, a function whose result is `any`, an island.
 * Never a guess.
 */
export type TreeType = ValueType | 'unknown';

/**
 * A node's address: the chain of child indexes from the root, in the order
 * {@link childrenOf} lists children. `[]` is the root. Stable for as long as
 * the text is: a re-parse of unchanged text yields the same paths.
 */
export type NodePath = readonly number[];

/** Whether a group requires every child (`&&`) or any child (`||`). */
export type GroupKind = 'all' | 'any';

/**
 * Why a stretch of text is an island — kept exactly as written, edited as
 * text. A non-sensitive constant; copy for each lives in the UI.
 *
 * - `unparseable` — the source does not parse, or is past the parse cap. The
 *   island covers the whole source.
 * - `empty` — a value surface's source is empty; it has no root value. (A
 *   boolean surface's empty source is an empty implicit group instead.)
 * - `unknown-identifier` — a bare identifier (`foo`, `undefined`) or `this`.
 * - `unknown-function` — a call to a name the catalog does not know, or whose
 *   callee is not a plain `name` / `Namespace.name` (`user.foo()`, `a.b.c()`).
 * - `unknown-internal-property` — a source's internal-property accessor naming
 *   a property the surface does not declare, or with a non-literal argument.
 * - `outside-sources` — a member read on something that is not one of the
 *   surface's sources (`app.name` in a group rule, `session.x`).
 * - `unsupported-member` — a member read the tree does not model: a nested
 *   path (`user.a.b`), a non-string computed key (`user[x]`), optional
 *   chaining, or a member of a non-identifier (`"a".length`).
 * - `sequence` — a comma or whitespace sequence (`(a, b)`, `a b`).
 * - `matches-operator` — Okta's deprecated regex operator, `x matches "re"`.
 *   The parser does not know it as an operator (it reads a whitespace
 *   sequence) and the evaluator does not run it; it is kept as written.
 * - `arithmetic` — a binary operator that is neither a comparison, a connective
 *   nor a string concatenation (`-`, `*`, `??`); a `+` chain with an operand that
 *   is not text (a number, boolean or `null` literal, a list, a node typed number,
 *   boolean or list, or arithmetic of its own: `user.a + 1`); a `+` on a surface
 *   that does not offer concatenation; or a unary operator other than negation
 *   and the minus of a number literal (`-user.x`, `~x`).
 * - `other-syntax` — any other shape: an array literal with a hole, a literal
 *   of a type the tree does not model.
 * - `unknown-context-attribute` — on an Identity Engine surface, a read of a
 *   context object (`security.`, `device.`, `session.`) at a path Okta's
 *   reference does not list.
 * - `receiver-type-unknown` — an Identity Engine method whose meaning depends on
 *   its receiver (`x.contains(y)`: text contains, or a list includes) called on
 *   a receiver whose type nothing pins.
 * - `string-ordering` — on an Identity Engine surface, `<`, `>`, `<=` or `>=`
 *   with a text side. Okta: "Avoid `<` and `>`, which compare as literal
 *   strings" — `'9.23.0' > '10.3.1'` holds — so no "more than" is stated.
 * - `safe-navigation` — on an Identity Engine surface, SpEL's `?.`, which
 *   yields null instead of failing on a null receiver.
 * - `not-spel` — on an Identity Engine surface, JavaScript syntax SpEL does not
 *   have (`===`, `!==`, a `[…]` list) — Okta would reject it, so it is not
 *   read as if it were valid.
 * - `collection-operation` — a SpEL projection or selection on a list
 *   (`.![profile.name]`, `.?[#this == 'mfa']`), whose bracketed expression no
 *   reader here models.
 * - `membership-criteria` — a `user.isMemberOf({…})` whose criteria no
 *   membership meaning states: a `group.type` or `group.source.id` key, several
 *   name prefixes, several criteria, or a value that is not a string literal.
 */
export type IslandReason =
  | 'unparseable'
  | 'empty'
  | 'unknown-identifier'
  | 'unknown-function'
  | 'unknown-internal-property'
  | 'outside-sources'
  | 'unsupported-member'
  | 'sequence'
  | 'matches-operator'
  | 'arithmetic'
  | 'other-syntax'
  | 'unknown-context-attribute'
  | 'receiver-type-unknown'
  | 'membership-criteria'
  | 'string-ordering'
  | 'collection-operation'
  | 'safe-navigation'
  | 'not-spel';

/** What every node carries. */
interface NodeBase {
  /**
   * The text the node replaces, its enclosing parentheses included, so an edit
   * over it never leaves a stray `(` behind.
   */
  readonly span: Span;
  /**
   * The node's own text, parentheses excluded. Equal to {@link span} when the
   * node is not parenthesised.
   */
  readonly inner: Span;
  /** The value type the node produces. */
  readonly type: TreeType;
}

/**
 * An ALL/ANY group: its children joined by one connective kind, flattened only
 * through unparenthesised links — `a && b && c` is one group of three, `a &&
 * (b && c)` a group holding a nested group. That keeps every gap between two
 * children exactly one connective token, so a connective can be re-spelled in
 * place and a child deleted with its own token.
 */
export interface GroupNode extends NodeBase {
  readonly kind: 'group';
  /** `all` for `&&`/`and`/`AND`, `any` for `||`/`or`/`OR`. */
  readonly connective: GroupKind;
  /** The operands, in source order. Two or more unless {@link implicit}. */
  readonly children: readonly TreeNode[];
  /**
   * The connective tokens between consecutive children —
   * `tokens[i]` sits between `children[i]` and `children[i + 1]`.
   */
  readonly tokens: readonly Span[];
  /**
   * Whether the group is the root wrapper a boolean surface puts around a
   * source that is not itself an and/or chain — one clause, or nothing. It has
   * no token of its own; its `connective` is `all`, and its type is its one
   * child's (`unknown` when empty).
   */
  readonly implicit: boolean;
}

/** A negation — `!x`, `not x`, `NOT x`. */
export interface NotNode extends NodeBase {
  readonly kind: 'not';
  /** The negated operand. */
  readonly operand: TreeNode;
  /** The negation token's span. */
  readonly token: Span;
}

/** A comparison: value · operator · value, where either side is any value node. */
export interface CompareNode extends NodeBase {
  readonly kind: 'compare';
  /** The comparison, whichever spelling the source used (`==`, `eq`, `===`). */
  readonly operator: ComparisonOperator;
  /** The operator token's span. */
  readonly token: Span;
  readonly left: TreeNode;
  readonly right: TreeNode;
}

/**
 * A string concatenation: two or more parts joined by `+`, flattened only
 * through unparenthesised links — `a + b + c` is one concatenation of three,
 * `a + (b + c)` one of two holding a nested one — so every gap between two
 * parts is exactly one `+` token. Its type is `string`.
 *
 * A part is any value node whose type is `string` or `unknown`: an attribute
 * the schema does not type is allowed, and the evaluator declines it
 * (`concat-non-string`) for a user whose value turns out not to be text. A part
 * known not to be text keeps the whole chain an `arithmetic` island.
 */
export interface ConcatNode extends NodeBase {
  readonly kind: 'concat';
  /** The parts, in source order. Two or more. */
  readonly parts: readonly TreeNode[];
  /** The `+` tokens — `tokens[i]` sits between `parts[i]` and `parts[i + 1]`. */
  readonly tokens: readonly Span[];
}

/** A call to a function the catalog knows. Arguments nest freely. */
export interface CallNode extends NodeBase {
  readonly kind: 'call';
  /** The catalog entry the call resolves to (`Time.now` → `Time.*`). */
  readonly name: CatalogName;
  /** The callee exactly as written — `String.toLowerCase`, `isMemberOfGroup`, `Time.now`. */
  readonly callee: string;
  /** The arguments, in source order. */
  readonly args: readonly TreeNode[];
  /** `test` when the catalog says the function returns a boolean, `value` otherwise. */
  readonly role: 'test' | 'value';
  /** Why the surface refuses the function, when it does. */
  readonly refused?: RefusalReason;
  /**
   * How an Identity Engine expression spells the call; absent for a plain
   * call (`String.toLowerCase(x)`). `method` is `x.toLowerCase()`, with the
   * receiver as the first argument; `criteria` is `user.isMemberOf({…})`, with
   * the group ids or names as the arguments. `callee` is then the catalog
   * name, so a draft and the node it re-reads as compare equal.
   */
  readonly form?: 'method' | 'criteria';
  /**
   * For `isMemberOfCriteria` and `getGroupsCriteria`: each criterion map as
   * written, in order. Its values are the call's arguments, `count` at a time.
   */
  readonly criteria?: readonly CallCriterion[];
}

/** The group attribute an Identity Engine `isMemberOf`/`getGroups` criterion tests. */
export type CriterionKey = 'group.id' | 'group.source.id' | 'group.type' | 'group.profile.name';

/** One criterion map of `user.isMemberOf({…}, {…})`, as written. */
export interface CallCriterion {
  readonly key: CriterionKey;
  /** `group.profile.name`'s `operator`, when written; Okta's default is `STARTS_WITH`. */
  readonly operator?: 'EXACT' | 'STARTS_WITH';
  /** Whether the value was written as a list (`{'a', 'b'}`): any of them. */
  readonly list: boolean;
  /** How many of the call's arguments are this criterion's values. */
  readonly count: number;
}

/** What an attribute node reads: a profile path, or an internal property. */
type AttributeTarget =
  | {
      /** The attribute key — `department`, `cost center`. **Untrusted.** */
      readonly path: string;
      /**
       * Present when the read is written with a computed key (`user["x"]`), so an
       * edit that re-prints it can keep that spelling. Absent for `user.x`.
       */
      readonly computed?: true;
      readonly internal?: undefined;
    }
  | {
      readonly path?: undefined;
      /**
       * The internal property read through the surface's accessor —
       * `user.getInternalProperty("status")` is `internal: 'status'`.
       */
      readonly internal: string;
    };

/** A read from one of the surface's sources: `user.department`, `user["cost center"]`. */
export type AttributeNode = NodeBase & {
  readonly kind: 'attribute';
  /** The source read from. Always one the surface offers. */
  readonly source: SourceId;
} & AttributeTarget;

/** A scalar literal. A minus applied to a number literal (`-5`) is one literal. */
export interface LiteralNode extends NodeBase {
  readonly kind: 'literal';
  /** The value. **Untrusted.** */
  readonly value: string | number | boolean | null;
  /** The literal's text exactly as written, quotes and minus included. */
  readonly raw: string;
}

/** An array literal. */
export interface ListNode extends NodeBase {
  readonly kind: 'list';
  readonly items: readonly TreeNode[];
  /**
   * Whether the list is written in braces (`{a, b}`), Okta's list literal.
   * `false` for a square-bracket list (`[a, b]`), which parses but is not
   * Okta syntax; the printer always writes braces.
   */
  readonly brace: boolean;
}

/**
 * Item `position` of a list: `user.roles[0]`, `{"a", "b"}[1]`. The list is any
 * value node; the position is a number literal, counting from 0, kept as
 * written (a negative or fractional one included — the evaluator declines those
 * with a reason). `user[0]`, a read of a source by position, is not an index.
 *
 * Its own kind rather than a field on {@link AttributeNode}: Okta indexes any
 * list — a brace list literal and a call's result as well as an attribute — so
 * an index wraps a value node instead of extending one of them.
 */
export interface IndexNode extends NodeBase {
  readonly kind: 'index';
  /** The list read from. */
  readonly target: TreeNode;
  /** The position, a number literal. */
  readonly position: LiteralNode;
}

/**
 * Okta's Elvis operator, `value ?: fallback` — read as "use, otherwise use":
 * the value, unless it is null or an empty string, in which case the fallback.
 */
export interface ElvisNode extends NodeBase {
  readonly kind: 'elvis';
  /** The value used when it is neither null nor an empty string. */
  readonly value: TreeNode;
  /** The value used otherwise. */
  readonly fallback: TreeNode;
}

/** A ternary: `test ? consequent : alternate`. */
export interface ConditionalNode extends NodeBase {
  readonly kind: 'conditional';
  readonly test: TreeNode;
  readonly consequent: TreeNode;
  readonly alternate: TreeNode;
}

/** Text the tree does not model — kept exactly as written. Its type is `unknown`. */
export interface IslandNode extends NodeBase {
  readonly kind: 'island';
  /** Why it is an island. */
  readonly reason: IslandReason;
}

/** One node of the expression tree. Discriminated on `kind`. */
export type TreeNode =
  | GroupNode
  | NotNode
  | CompareNode
  | ConcatNode
  | CallNode
  | AttributeNode
  | LiteralNode
  | ListNode
  | IndexNode
  | ElvisNode
  | ConditionalNode
  | IslandNode;

/**
 * The type the org's schema gives an attribute of a source, or `undefined`
 * when the schema does not type it. Supplied to `projectTree`; without one,
 * every attribute is `unknown`.
 */
export type AttributeTypeLookup = (source: SourceId, path: string) => ValueType | undefined;
