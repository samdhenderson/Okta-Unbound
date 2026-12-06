/**
 * @module shared/rules/builder/lint/types
 * @description The rule builder's lint vocabulary: what a finding is, the codes it can carry, the
 * typed payload each code brings, and the context a lint may read.
 *
 * @remarks
 * - Codes and data only, never a sentence (`docs/claims.md`, "Evidence is structural"). The list
 *   that renders findings owns every word, and branches on {@link Finding.code} and its typed
 *   `data`, so copy can be rewritten without moving a check.
 * - Every string in a payload (attribute names, group ids, rule ids) is tenant data: render
 *   escaped, never log.
 *
 * @see docs/rule-builder.md
 */

import type { FormattedRule, OktaUser } from '../../../types';
import type { OktaUserProfileSchema } from '../../../schemas/okta';
import type { RuleUnevaluableReason } from '../../../ruleEvaluator';
import type { ComparisonOperator } from '../../clauseShape';
import type { Arity, ValueType } from '../../dialect/catalog';
import type { RefusalReason } from '../../dialect/groupRule';
import type { Span } from '../../ruleParser';
import type { TextPatch } from '../patch';

/** How much a finding matters. The status vocabulary is `danger`, never `error`. */
export type LintSeverity = 'danger' | 'warning' | 'info';

/**
 * What the reader's draft is checked against. Every field is optional: a lint
 * whose field is absent emits nothing, so a missing input never reads as a
 * finding, and its silence is not an assertion that the draft is clean.
 */
export interface LintContext {
  /**
   * The org's default user-profile schema (`GET /api/v1/meta/schemas/user/default`).
   * Group rules validate against the default user type only, so this is the
   * attribute inventory a condition can read. `null` and absent both mean
   * "not loaded".
   */
  readonly schema?: OktaUserProfileSchema | null;
  /** The org's group rules, as `loadOrgRules` formats them. */
  readonly rules?: readonly FormattedRule[];
  /**
   * The org's **complete** group list. A partial list must not be passed:
   * pinning a name-based reference to the groups it matches is only exact over
   * every group the name could match (`docs/claims.md`).
   */
  readonly groups?: readonly { readonly id: string; readonly name: string }[];
  /** The rule being edited, so it is not reported as its own duplicate or cascade. */
  readonly ruleId?: string;
  /** The draft's name and target groups. */
  readonly envelope?: { readonly name: string; readonly groupIds: readonly string[] };
  /**
   * The users the builder's preview already holds (a pressed preview's
   * candidates or a reader-picked group's members) for the data-backed lints.
   * Absent until one has finished; nothing is read to fill it.
   */
  readonly population?: HeldPopulation | null;
}

/** What every held population carries. */
interface HeldPopulationBase {
  /** The held users. */
  readonly users: readonly OktaUser[];
  /**
   * Whether every user the source covers arrived and validated: a finished
   * group walk, or a candidate walk that read every page.
   */
  readonly complete: boolean;
  /**
   * The condition text the population answers for, or `null` when it answers
   * for any text (a group's members held with whole profiles). A lint whose text
   * differs emits nothing from it.
   */
  readonly expression: string | null;
}

/**
 * Users the preview holds, and what they cover. **PII:** never logged, never
 * stored; findings carry counts and the attribute values they name, nothing else.
 *
 * - `group-scope`: the members of the group the reader picked
 *   (`useGroupScopedPreview`). Every count over them is a count of that group.
 * - `candidates`: a pressed preview's candidates (`useRulePreview`): the users
 *   a search or the referenced rosters returned for the expression, a superset
 *   of every user that condition can match.
 */
export type HeldPopulation =
  | (HeldPopulationBase & {
      readonly source: 'group-scope';
      /** The group's name, as the counts name it. Tenant data. */
      readonly groupName: string;
    })
  | (HeldPopulationBase & { readonly source: 'candidates' });

/**
 * Who a data-backed finding's counts are over.
 *
 * - `group`: a finished walk of the picked group: every member of it.
 * - `group-partial`: a group walk that stopped before the end (capped,
 *   cancelled, failed, or a row dropped): the members it read.
 * - `candidates`: a pressed preview's candidates for this condition.
 */
export type PopulationScope =
  | {
      readonly kind: 'group';
      /** How many distinct users the counts are over. */
      readonly users: number;
      /** The group's name. Tenant data. */
      readonly groupName: string;
    }
  | {
      readonly kind: 'group-partial';
      readonly users: number;
      readonly groupName: string;
    }
  | {
      readonly kind: 'candidates';
      /** How many distinct users the counts are over. */
      readonly users: number;
    };

/** One spelling of a value that differs from the literal only in case. */
export interface CaseVariant {
  /** The value as held. Tenant data: render escaped, never log. */
  readonly value: string;
  /** Distinct held users holding exactly this value. */
  readonly count: number;
}

/** The shape a top-level or connective operand has that is never a boolean. */
export type NonBooleanShape =
  /** A string, number or `null` literal. */
  | 'literal'
  /** A call to a function that returns a string, number or list. */
  | 'value-function'
  /** An arithmetic operator (`-`, `*`, `/`, `%`, or `+` with an operand that is not text). */
  | 'arithmetic'
  /** Text joined with `+`, which yields text. */
  | 'concat'
  /** A bare `user.*` read whose schema type is not `boolean`. */
  | 'attribute'
  /** An array literal. */
  | 'list'
  /** A ternary whose branches both have the same non-boolean type. */
  | 'conditional'
  /** An index into a list whose items have a non-boolean type. */
  | 'index'
  /** An Elvis (`a ?: b`) whose sides both have the same non-boolean type. */
  | 'elvis';

/**
 * How many groups a name-based membership call matches in the org today, or
 * why that count is not stated.
 */
export type GroupNameMatch =
  | {
      readonly counted: true;
      /** Ids of every group the call's argument(s) match, in snapshot order. */
      readonly groupIds: readonly string[];
    }
  | {
      readonly counted: false;
      /**
       * - `no-group-list`: the context carried no group list.
       * - `non-literal-argument`: an argument is not a string literal.
       * - `regex-declined`: the bounded regex engine declined the pattern, or a group name.
       */
      readonly reason: 'no-group-list' | 'non-literal-argument' | 'regex-declined';
    };

/** The typed payload each code carries. `null` means the code carries none. */
export interface FindingData {
  /** The source is empty or whitespace. */
  readonly empty: null;
  /** The source does not parse. */
  readonly 'parse-error': {
    /** Offset jsep stopped at, or `null` when the parser reported none. */
    readonly index: number | null;
  };
  /** The source is longer than the panel will parse at all. */
  readonly 'too-long': {
    readonly length: number;
    /** The panel's own parse cap. It is not Okta's limit, which is pending verification. */
    readonly parseCap: number;
  };
  /**
   * A list written in square brackets (`["a", "b"]`). Okta's expression
   * language is a subset of SpEL, whose list literal is braced and where `[ ]`
   * only reads an item by position, so this is not Okta list syntax.
   */
  readonly 'list-square-brackets': null;
  /** The whole condition, or a connective operand, can never be a boolean. */
  readonly 'not-a-boolean': { readonly shape: NonBooleanShape };
  /**
   * A call to a function the surface refuses, read from the typed tree's
   * `CallNode.refused`, and from the surface's refusal table for a call inside
   * text the tree keeps as an island.
   */
  readonly 'refused-function': { readonly function: string; readonly reason: RefusalReason };
  /** A catalog function called with an argument count its signature does not accept. */
  readonly 'arg-count': {
    /** The callee as written. */
    readonly function: string;
    /** How many arguments the call passes. */
    readonly argCount: number;
    /** The counts the signature accepts. */
    readonly arity: Arity;
  };
  /** A call argument whose inferred type differs from its parameter's type. */
  readonly 'arg-type-mismatch': {
    /** The callee as written. */
    readonly function: string;
    /** The argument's position, from 0. */
    readonly index: number;
    /** The parameter's type. Never `any`: an `any` slot accepts every type. */
    readonly expected: ValueType;
    /** The argument's inferred type. Never `unknown`: an untyped argument is not reported. */
    readonly actual: ValueType;
  };
  /** A member read on something that is not one of the surface's sources (`app.name`). */
  readonly 'source-outside-surface': {
    /** The identifier read from (`app`, `session`). Tenant text. */
    readonly source: string;
  };
  /** A comparison whose two sides have known, different types. */
  readonly 'compare-type-mismatch': {
    readonly operator: ComparisonOperator;
    readonly left: ValueType;
    readonly right: ValueType;
  };
  /** A clause the panel's evaluator cannot answer. */
  readonly 'unevaluable-here': { readonly reasonCode: RuleUnevaluableReason };
  /** A `user.*` read naming no property of the default user schema. */
  readonly 'unknown-attribute': {
    readonly attribute: string;
    /** The schema property it most likely means, or `null` when none is unambiguous. */
    readonly suggestion: string | null;
  };
  /** A list (schema type `array`) attribute compared with `==` / `!=`. */
  readonly 'list-attribute-equality': {
    readonly attribute: string;
    readonly operator: 'eq' | 'ne';
  };
  /** A boolean attribute compared with a quoted `"true"`/`"false"`, or a string one with a bare keyword. */
  readonly 'boolean-string-mismatch': {
    readonly attribute: string;
    readonly attributeType: 'boolean' | 'string';
    readonly literal: 'true' | 'false';
  };
  /** A number attribute compared with a string literal, or a string one with a number. */
  readonly 'number-string-mismatch': {
    readonly attribute: string;
    readonly attributeType: 'number' | 'integer' | 'string';
  };
  /** A membership call that names groups by name rather than by id. */
  readonly 'name-based-group-reference': {
    readonly function: string;
    readonly match: GroupNameMatch;
  };
  /** A group this condition reads is the target of another active rule. */
  readonly 'cascade-upstream': { readonly groupId: string; readonly ruleIds: readonly string[] };
  /** A group this rule targets is read by another active rule's condition. */
  readonly 'cascade-downstream': { readonly groupId: string; readonly ruleIds: readonly string[] };
  /** Another rule carries the same condition. */
  readonly 'duplicate-condition': { readonly ruleIds: readonly string[] };
  /** The rule name is blank once trimmed. */
  readonly 'name-empty': null;
  /** The rule name is over Okta's limit. */
  readonly 'name-too-long': { readonly length: number; readonly limit: number };
  /** Another rule already has this name (case-insensitive). */
  readonly 'name-taken': { readonly ruleIds: readonly string[] };
  /** The rule targets no group. */
  readonly 'targets-none': null;
  /** The rule targets more groups than Okta allows. */
  readonly 'targets-over-limit': { readonly count: number; readonly limit: number };
  /**
   * A case-sensitive `==` against a string, where held users hold the value in
   * another case. Every count is exact over {@link PopulationScope}.
   */
  readonly 'case-variants': {
    readonly attribute: string;
    /** The literal as written. Tenant data. */
    readonly literal: string;
    /** Distinct held users whose value equals the literal exactly. */
    readonly exact: number;
    /** The other spellings, most held first, then by value. Never empty. */
    readonly variants: readonly CaseVariant[];
    readonly scope: PopulationScope;
  };
  /**
   * A clause no held user matches, shown from a population complete for the
   * question: a finished group walk (no member matches), or complete candidates
   * the clause's matches are provably inside (it is reached from the root
   * through `or` alone).
   */
  readonly 'zero-matches': {
    readonly scope: Exclude<PopulationScope, { kind: 'group-partial' }>;
  };
}

/** Every lint code. */
export type LintCode = keyof FindingData;

/** Every fix a finding can offer. Copy for each lives in the UI. */
export type FixCode =
  /** Turn each lone `=` outside a string into `==`. */
  | 'double-equals'
  /** Delete the clause and its adjacent connective. */
  | 'remove-clause'
  /** Replace the attribute name with the suggested schema property. */
  | 'replace-attribute'
  /** Rewrite `user.x == v` as `Arrays.contains(user.x, v)`. */
  | 'use-arrays-contains'
  /** `"true"` → `true`. */
  | 'unquote-boolean'
  /** `true` → `"true"`. */
  | 'quote-boolean'
  /** `"42"` → `42`. */
  | 'unquote-number'
  /** `42` → `"42"`. */
  | 'quote-number'
  /** Replace the name-based call with the ids of the groups it matches today. */
  | 'pin-to-group-ids'
  /** Wrap the subject in `String.toLowerCase` and lowercase the literal (the Aa edit). */
  | 'ignore-case'
  /** Rewrite a square-bracket list's `[` `]` as `{` `}`, Okta's list literal. */
  | 'use-braces';

/** A fix: a code to name it, and the patches that apply it as one edit. */
export interface LintFix {
  readonly code: FixCode;
  readonly patches: readonly TextPatch[];
}

/** The fields every finding carries. */
interface FindingBase<C extends LintCode> {
  readonly code: C;
  readonly severity: LintSeverity;
  /** Where in the source, or `null` for a finding about the whole rule. */
  readonly span: Span | null;
  readonly fix?: LintFix;
}

/** One finding, discriminated on `code` so its `data` is typed. */
export type Finding = {
  [C in LintCode]: FindingData[C] extends null
    ? FindingBase<C>
    : FindingBase<C> & { readonly data: FindingData[C] };
}[LintCode];

/** The finding for one code. */
export type FindingOf<C extends LintCode> = Extract<Finding, { code: C }>;
