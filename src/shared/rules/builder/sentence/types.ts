/**
 * @module shared/rules/builder/sentence/types
 * @description The sentence lens's shapes: an expression tree read as
 * sentences — "users who match all of: department is “Sales”, title starts
 * with “VP”" — for the redesigned rule builder.
 *
 * The lens is **a view, not a second model**. Every element is read off a
 * projected {@link TreeNode} and carries the {@link NodePath} it came from, so
 * the UI hands an intent back by path and the intent (`sentence/intents`)
 * compiles to the existing tree edits — text patches, so bytes no edit touches
 * never change. Every field is a code or tenant data, never copy: the words are
 * the UI's (`sentenceCopy`), keyed by these codes.
 *
 * Every string a value carries (a literal, an attribute path) is untrusted
 * tenant text: render escaped, never log.
 */

import type { CatalogName, SourceId } from '../../dialect/catalog';
import type { Span } from '../../ruleParser';
import type { IgnoreCaseState } from '../tree/caseEdits';
import type { IslandReason, NodePath } from '../tree/types';

/**
 * The type an operator list follows: the four kinds of value a condition's
 * subject can have. `unknown` when nothing pins it (an attribute the schema
 * does not type, no schema loaded).
 */
export type OperandType = 'text' | 'number' | 'boolean' | 'list';

/** An {@link OperandType}, or `unknown` when nothing pins it. Never a guess. */
export type SentenceType = OperandType | 'unknown';

/**
 * A condition's operator, by meaning. Each reads and writes one EL shape
 * (`sentence/operators`): `is` is `L == R`, `contains` is
 * `String.stringContains(L, R)`, `notContains` is its negation, and so on.
 */
export type OperatorId =
  | 'is'
  | 'isNot'
  | 'oneOf'
  | 'notOneOf'
  | 'contains'
  | 'notContains'
  | 'startsWith'
  | 'notStartsWith'
  | 'endsWith'
  | 'notEndsWith'
  | 'isSet'
  | 'isNotSet'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'isTrue'
  | 'isFalse'
  | 'includes'
  | 'notIncludes'
  | 'isEmpty'
  | 'isNotEmpty';

/**
 * A function step's id (`sentence/steps`): the named ones the handoff draws as
 * chips (`lowerCase`, `partAfter`, `item`, …), and one per other catalog
 * function whose first parameter is its subject (`replace`, `substring`, …).
 */
export type StepId =
  | 'lowerCase'
  | 'upperCase'
  | 'removeSpaces'
  | 'partBefore'
  | 'partAfter'
  | 'length'
  | 'size'
  | 'csv'
  | 'item'
  | 'replace'
  | 'substring'
  | 'append'
  | 'stringSwitch'
  | 'add'
  | 'remove'
  | 'clear';

/** How a group joins its children: every one, any one, or none of them. */
export type GroupMode = 'all' | 'any' | 'none';

/**
 * Whether the schema knows an attribute: `known`, `unknown` (the schema was
 * read and does not have it), or `unchecked` (no schema was supplied, so
 * nothing is claimed either way).
 */
export type AttributeStanding = 'known' | 'unknown' | 'unchecked';

/** One step of a chain: a function applied to the value before it. */
export interface SentenceStep {
  /** The call (or index) node that applies the step. */
  readonly path: NodePath;
  readonly id: StepId;
  /** The catalog function, or `index` for `L[n]`. */
  readonly fn: CatalogName | 'index';
  /**
   * The step's own arguments, after its subject: `"@"` for `partAfter`; the
   * position for `item` (a number literal, counting from 0 as written).
   */
  readonly args: readonly SentenceValue[];
}

/** A value: what sits on either side of an operator, or anywhere a value goes. */
export type SentenceValue =
  | {
      readonly kind: 'attribute';
      readonly path: NodePath;
      readonly source: SourceId;
      /** The attribute key (`department`), or `undefined` for an internal property. **Untrusted.** */
      readonly attribute?: string;
      /** The internal property read through the surface's accessor (`status`). */
      readonly internal?: string;
      readonly standing: AttributeStanding;
    }
  | {
      readonly kind: 'literal';
      readonly path: NodePath;
      readonly t: 'text' | 'number' | 'boolean' | 'null';
      /** **Untrusted.** */
      readonly value: string | number | boolean | null;
    }
  | { readonly kind: 'list'; readonly path: NodePath; readonly items: readonly SentenceValue[] }
  | {
      /** A value with steps applied, innermost first. */
      readonly kind: 'chain';
      readonly path: NodePath;
      readonly base: SentenceValue;
      /** One or more, innermost first; the last one's path is the chain's. */
      readonly steps: readonly SentenceStep[];
    }
  | {
      /** `a + b + c`, or `String.join(separator, a, b)`. */
      readonly kind: 'joined';
      readonly path: NodePath;
      readonly parts: readonly SentenceValue[];
      readonly separator?: SentenceValue;
    }
  | {
      /** `first ?: then` — first, unless it is null or empty text. */
      readonly kind: 'fallback';
      readonly path: NodePath;
      readonly first: SentenceValue;
      readonly then: SentenceValue;
    }
  | {
      /** `test ? use : otherwise` inside a value. */
      readonly kind: 'choice';
      readonly path: NodePath;
      /** The test, as a group: itself when it is one, else a group of one around it. */
      readonly test: SentenceGroup;
      readonly use: SentenceValue;
      readonly otherwise: SentenceValue;
    }
  | { readonly kind: 'function'; readonly path: NodePath; readonly call: SentenceCall }
  | {
      /**
       * A condition used where a value goes (a ternary branch, an argument), as
       * a group: itself when it is one, else a group of one around it.
       */
      readonly kind: 'condition';
      readonly path: NodePath;
      readonly group: SentenceGroup;
    }
  | {
      /** A value surface whose source is empty: there is no value yet. */
      readonly kind: 'empty';
      readonly path: NodePath;
    }
  | {
      readonly kind: 'kept';
      readonly path: NodePath;
      readonly span: Span;
      readonly reason: IslandReason;
    };

/** A catalog call shown generically: its function and its arguments as values. */
export interface SentenceCall {
  readonly path: NodePath;
  readonly name: CatalogName;
  /** The callee exactly as written. **Untrusted** only in that it is source text. */
  readonly callee: string;
  readonly args: readonly SentenceValue[];
}

/**
 * How a group-membership row names its groups:
 *
 * - `ids` — `isMemberOfGroup` / `isMemberOfAnyGroup`, by Okta group id;
 * - `name` — `isMemberOfGroupName`; `anyName` — `isMemberOfAnyGroupName`;
 * - `nameStartsWith`, `nameContains`, `nameRegex` — the name-pattern functions.
 */
export type MembershipBy =
  'ids' | 'name' | 'anyName' | 'nameStartsWith' | 'nameContains' | 'nameRegex';

/** A comparison or test, read as subject · operator · right side. */
export interface SentenceCondition {
  readonly kind: 'condition';
  /** The row: the comparison or test, or the `!` around it. */
  readonly path: NodePath;
  /** The comparison or test call itself — `path` without its `!`. */
  readonly test: NodePath;
  readonly operator: OperatorId;
  readonly subject: SentenceValue;
  /** The right side: one value, the items of `oneOf`'s list, or none. */
  readonly right?: SentenceValue | readonly SentenceValue[];
  /** Which side of a comparison the subject is written on (`"x" == user.a` is `right`). */
  readonly subjectSide: 'left' | 'right';
  /**
   * `not` when the operator is read through a `!` around its inverse —
   * `!(a == b)` reads `isNot`. Absent when the text is the operator's own form.
   */
  readonly negatedVia?: 'not';
  /** The type the operator list follows. */
  readonly type: SentenceType;
  /** Whether the test ignores case (`tree/caseEdits`); absent where it cannot. */
  readonly ignoreCase?: IgnoreCaseState;
}

/** A group-membership row. */
export interface SentenceMembership {
  readonly kind: 'membership';
  /** The row: the call, or the `!` around it. */
  readonly path: NodePath;
  /** The membership call. */
  readonly call: NodePath;
  readonly by: MembershipBy;
  /** The group ids, for `ids`. **Untrusted.** */
  readonly groupIds?: readonly string[];
  /** The names or patterns, for every other kind — one, or several for `anyName`. */
  readonly names?: readonly SentenceValue[];
  readonly negated: boolean;
}

/**
 * Any other boolean call — shown generically, so nothing editable becomes
 * kept. A `!` around one is a `none` group of one.
 */
export interface SentenceFunction {
  readonly kind: 'function';
  readonly path: NodePath;
  readonly call: SentenceCall;
}

/** A value standing where a condition goes: `user.isContractor`, a ternary. */
export interface SentenceValueRow {
  readonly kind: 'value';
  readonly path: NodePath;
  readonly value: SentenceValue;
}

/** Text the tree does not model, kept exactly as written. */
export interface SentenceKept {
  readonly kind: 'kept';
  readonly path: NodePath;
  readonly span: Span;
  readonly reason: IslandReason;
}

/**
 * A group of rows joined by one mode.
 *
 * - `all` / `any` — an `&&` / `||` group (or the implicit root wrapper);
 * - `none` — a `!` around an `||` group: none of its children; or a `!`
 *   around anything else with no inverse operator: none of [that one thing].
 *   `!(a && b)` is therefore none of [all of [a, b]] — "not both" — never
 *   none of [a, b], which would be "neither".
 */
export interface SentenceGroup {
  readonly kind: 'group';
  /** The group's node: the tree group, or the `!` of a `none` group. */
  readonly path: NodePath;
  readonly mode: GroupMode;
  readonly children: readonly SentenceItem[];
  /**
   * The tree group holding {@link children}, when there is one — for `all` and
   * `any` the group itself, for a `none` over an `||` group that group.
   * Absent for a group of one lone child (a `!` around one thing, a ternary's
   * test that is not a group): it has no connective until a second is added.
   */
  readonly container?: NodePath;
  /**
   * Whether it is a wrapper with no text of its own: the implicit root group
   * of a boolean surface, or the group of one read around a lone condition
   * that stands where a group is expected (a ternary's test). A wrapper's
   * `path` is its root's or its one child's.
   */
  readonly implicit: boolean;
}

/** One row of a group. */
export type SentenceItem =
  | SentenceGroup
  | SentenceCondition
  | SentenceMembership
  | SentenceFunction
  | SentenceValueRow
  | SentenceKept;

/** A whole expression, read for its surface. */
export type Sentence =
  /** A boolean surface: the root group. */
  | { readonly shape: 'condition'; readonly root: SentenceGroup }
  /** A value surface whose root is a ternary: a condition, its value, its otherwise. */
  | {
      readonly shape: 'conditional-value';
      readonly path: NodePath;
      readonly condition: SentenceGroup;
      readonly use: SentenceValue;
      readonly otherwise: SentenceValue;
    }
  /** A value surface with any other root. */
  | { readonly shape: 'value'; readonly value: SentenceValue }
  /** Text that does not parse: one span, kept as written. */
  | { readonly shape: 'unparseable'; readonly kept: SentenceKept };

/**
 * What the lens reads beside the tree: whether the schema knows an attribute.
 * Without it every attribute is `unchecked`.
 */
export interface SentenceLookup {
  readonly known?: (source: SourceId, path: string) => boolean;
}
