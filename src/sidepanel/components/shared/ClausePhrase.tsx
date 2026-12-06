/**
 * @module sidepanel/components/shared/ClausePhrase
 * @description One leaf clause stated as a sentence, **department** (lowercased) equals
 * `"sales"`, instead of as the Okta expression it came from,
 * `String.toLowerCase(user.department) == "sales"`.
 *
 * @remarks
 * - Every phrase is composed from a {@link module:shared/rules/explainExpression.LeafPredicate},
 *   so the wording here can be rewritten without moving a gate.
 * - A predicate the explainer could not state exactly is absent, and the caller prints the clause
 *   text instead. The clause's outcome is the chip beside the sentence, never a qualifier in it.
 * - The attribute path and every operand are untrusted tenant data, rendered as escaped React
 *   text and never logged.
 */
import React from 'react';
import type {
  ComparisonOperator,
  LeafPredicate,
  SeparatorSubjectTransformFn,
  SubjectDescription,
  SubjectTransform,
} from '../../../shared/rules/clauseShape';
import type { RuleExprValue } from '../../../shared/ruleEvaluator';
import { attributeDisplayName, formatRuleValue } from './ruleValueText';

/**
 * Transforms that read as a parenthetical after the attribute name, as in
 * **department** (lowercased).
 */
const TRANSFORM_PARENTHETICAL: Partial<Record<SubjectTransform['fn'], string>> = {
  toLowerCase: 'lowercased',
  toUpperCase: 'uppercased',
  removeSpaces: 'spaces removed',
  toCsvString: 'joined as text',
};

/**
 * Transforms that read as a prefix instead, because they change *what the
 * sentence is about*: `String.len(user.x) > 3` asks about the length, not about
 * `x`. The separator forms open with "part of" and close with their separator.
 */
const TRANSFORM_PREFIX: Partial<Record<SubjectTransform['fn'], string>> = {
  len: 'length of',
  size: 'count of',
  substringAfter: 'part of',
  substringBefore: 'part of',
};

/** The word before a separator transform's literal: part of **login** after `"@"`. */
const SEPARATOR_WORD: Record<SeparatorSubjectTransformFn, string> = {
  substringAfter: 'after',
  substringBefore: 'before',
};

/** Comparison → the words for it. The only vocabulary; no synonyms elsewhere. */
const OPERATOR_WORDS: Record<ComparisonOperator, string> = {
  eq: 'equals',
  ne: 'does not equal',
  lt: 'is less than',
  lte: 'is at most',
  gt: 'is greater than',
  gte: 'is at least',
};

/** One operand, in the same mono treatment the evidence lines use. */
const OperandText: React.FC<{ value: RuleExprValue }> = ({ value }) => (
  <span className="font-mono text-xs text-neutral-700">{formatRuleValue(value)}</span>
);

/**
 * The subject of a phrase: the attribute name in bold, its prefix transforms
 * outermost-first before it, and its parenthetical and separator transforms
 * innermost-first after it, so
 * `String.toLowerCase(String.substringAfter(user.login, "@"))` reads part of
 * **login** after `"@"` (lowercased), and the reverse nesting reads part of
 * **login** (lowercased) after `"@"`.
 */
const SubjectText: React.FC<{ subject: SubjectDescription }> = ({ subject }) => {
  // `transforms` is innermost-first, so the outermost prefix — the one the
  // sentence leads with — is the last entry.
  const prefixes = [...subject.transforms]
    .reverse()
    .map((transform) => TRANSFORM_PREFIX[transform.fn])
    .filter((word): word is string => word !== undefined);

  // Suffixes stay in application order: a run of parentheticals is grouped, and
  // a separator closes the run before it, so the nesting order stays visible.
  const suffixes: React.ReactNode[] = [];
  let pending: string[] = [];
  const flush = (): void => {
    if (pending.length > 0) suffixes.push(` (${pending.join(', ')})`);
    pending = [];
  };
  subject.transforms.forEach((transform, index) => {
    if (transform.fn === 'substringAfter' || transform.fn === 'substringBefore') {
      flush();
      suffixes.push(
        <React.Fragment key={index}>
          {` ${SEPARATOR_WORD[transform.fn]} `}
          <OperandText value={transform.separator} />
        </React.Fragment>,
      );
      return;
    }
    const word = TRANSFORM_PARENTHETICAL[transform.fn];
    if (word !== undefined) pending.push(word);
  });
  flush();

  return (
    <>
      {prefixes.length > 0 && `${prefixes.join(' ')} `}
      <b className="font-semibold">{attributeDisplayName(subject.path)}</b>
      {suffixes}
    </>
  );
};

/** The verb of the three substring forms and of `Arrays.contains`, with its polarity. */
function membershipVerb(form: LeafPredicate['form'], negated: boolean): string {
  switch (form) {
    case 'starts-with':
      return negated ? 'does not start with' : 'starts with';
    case 'ends-with':
      return negated ? 'does not end with' : 'ends with';
    case 'array-contains':
      return negated ? 'does not include' : 'includes';
    default:
      return negated ? 'does not contain' : 'contains';
  }
}

/** The sentence for one predicate. */
const PhraseBody: React.FC<{ predicate: LeafPredicate }> = ({ predicate }) => {
  switch (predicate.form) {
    case 'compare':
      return (
        <>
          <SubjectText subject={predicate.subject} /> {OPERATOR_WORDS[predicate.operator]}{' '}
          <OperandText value={predicate.operand} />
        </>
      );
    case 'compare-subjects':
      return (
        <>
          <SubjectText subject={predicate.left} /> {OPERATOR_WORDS[predicate.operator]}{' '}
          <SubjectText subject={predicate.right} />
        </>
      );
    case 'contains':
    case 'starts-with':
    case 'ends-with':
    case 'array-contains':
      return (
        <>
          <SubjectText subject={predicate.subject} />{' '}
          {membershipVerb(predicate.form, predicate.negated)}{' '}
          <OperandText value={predicate.operand} />
        </>
      );
    case 'empty':
      return (
        <>
          <SubjectText subject={predicate.subject} />{' '}
          {predicate.negated ? 'is not empty' : 'is empty'}
        </>
      );
    case 'boolean-attribute':
      // The evaluator resolves a bare-attribute clause only when the attribute
      // really is a boolean, so "is true"/"is false" is exact rather than a
      // reading of truthiness.
      return (
        <>
          <SubjectText subject={predicate.subject} /> {predicate.negated ? 'is false' : 'is true'}
        </>
      );
  }
};

/** Props for {@link ClausePhrase}. */
export interface ClausePhraseProps {
  /** The structured description to state in words. */
  predicate: LeafPredicate;
  /** Layout classes only: spacing and min-width. The type treatment is this component's. */
  className?: string;
}

/**
 * One leaf clause as a sentence, composed from its
 * {@link module:shared/rules/explainExpression.LeafPredicate}.
 *
 * @example
 * // predicate: { form: 'compare', subject: { path: 'user.department',
 * //   transforms: [{ fn: 'toLowerCase' }] }, operator: 'eq', operand: 'sales' }
 * // renders:   department (lowercased) equals "sales"
 */
const ClausePhrase: React.FC<ClausePhraseProps> = ({ predicate, className = '' }) => (
  <span className={`text-xs break-words text-neutral-900 ${className}`.trim()}>
    <PhraseBody predicate={predicate} />
  </span>
);

export default ClausePhrase;
