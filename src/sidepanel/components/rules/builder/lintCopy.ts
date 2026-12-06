/**
 * @module sidepanel/components/rules/builder/lintCopy
 * @description The builder's words for every lint finding and every fix.
 *
 * @remarks
 * - Pure. The lint engine (`shared/rules/builder/lint`) ships codes and typed data, never a
 *   sentence; this module owns every word, and nothing gates on what it returns, so the copy
 *   can be rewritten without moving a check.
 * - Each sentence asserts or withholds. A type finding states the attribute's schema type
 *   and what it is compared with, never a prediction of what Okta returns at runtime.
 * - The parse cap is the panel's own limit and is stated as such. Okta's own length limit is
 *   not claimed.
 * - A count is printed only when the lint counted it; otherwise the reason it did not is.
 * - Every attribute, function and group name interpolated here is tenant data: React
 *   escapes it on render, and it is never logged.
 *
 * @see docs/claims.md
 */
import type {
  Finding,
  FindingOf,
  NonBooleanShape,
  PopulationScope,
} from '../../../../shared/rules/builder/lint';
import type { Arity, ValueType } from '../../../../shared/rules/dialect/catalog';
import type { RefusalReason } from '../../../../shared/rules/dialect/groupRule';
import { unevaluableReasonText } from '../../../../shared/rules/unevaluableReasonText';
import { pluralize } from '../../../../shared/utils/plural';
import type { GroupNameResolver } from '../../shared';

/** Why a clause shape is not a true-or-false test. */
const NOT_A_BOOLEAN_TEXT: Readonly<Record<NonBooleanShape, string>> = {
  literal: 'This clause is a fixed value, not a true-or-false test.',
  'value-function':
    'This clause calls a function that returns a value, not true or false. Compare its result with something.',
  arithmetic: 'This clause is arithmetic, which yields a number, not true or false.',
  concat:
    'This clause joins text with +, which yields text, not true or false. Compare its result with something.',
  attribute:
    'This clause reads an attribute whose schema type is not boolean, so on its own it is not a true-or-false test. Compare it with a value.',
  list: 'This clause is a list, not a true-or-false test.',
  conditional:
    'This clause chooses between two values of the same type, and neither is true or false. Compare its result with something.',
  index:
    'This clause picks one item from a list whose items are not true or false. Compare the item with something.',
  elvis:
    'This clause uses a value or its fallback, and neither is true or false. Compare its result with something.',
};

/** A value type with its article, as a sentence names it. */
const TYPE_PHRASE: Readonly<Record<ValueType, string>> = {
  string: 'a string',
  number: 'a number',
  boolean: 'a boolean',
  array: 'a list',
};

/** The argument counts a signature accepts: "3 arguments", "at least 1 argument". */
function arityText({ min, max, repeat }: Arity): string {
  if (repeat === 0) {
    return min === max ? pluralize(max, 'argument') : `${min} to ${pluralize(max, 'argument')}`;
  }
  if (repeat === 1) return `at least ${pluralize(max, 'argument')}`;
  return `${pluralize(max, 'argument')} followed by any number of sets of ${repeat}`;
}

/**
 * The second half of a refused-function sentence: why the builder refuses it.
 * Shared with the expression editor's function picker, which lists a refused
 * function with this reason.
 */
export const REFUSAL_TEXT: Readonly<Record<RefusalReason, string>> = {
  'okta-rejects-in-group-rule': 'Okta rejects it inside a group-rule condition.',
  'org-timezone-unreadable':
    'its result depends on the org’s timezone, which the panel cannot read.',
  'java-regex-target':
    'its target is a Java regular expression, which the panel does not run on tenant text.',
  'returns-collection': 'it returns a list, and no comparison in a condition accepts a list.',
  'group-claims-only': 'Okta documents it for group claims only.',
  'oie-only': 'it exists only in Identity Engine expressions.',
  'not-in-oie-reference': 'Okta’s Identity Engine expression reference does not list it.',
  'no-oie-spelling': 'an Identity Engine expression has no way to write it.',
  'read-only-shape': 'the panel reads and states it, but has no rows to write it with.',
};

/** Why a name-based reference's groups were not counted. */
const UNCOUNTED_TEXT: Readonly<
  Record<
    Extract<FindingOf<'name-based-group-reference'>['data']['match'], { counted: false }>['reason'],
    string
  >
> = {
  'no-group-list': 'the panel does not hold the org’s complete group list',
  'non-literal-argument': 'an argument is not a fixed string',
  'regex-declined': 'the pattern, or a group name, is outside what the panel’s regex engine runs',
};

/**
 * The over-match sentence: what a name-based membership function does that an id-based one
 * does not. Shared with the expression editor's membership block.
 *
 * @param fn - The membership function as written. **Untrusted.**
 * @returns The sentence.
 */
export function nameBasedReferenceText(fn: string): string {
  return `${fn} picks groups by name, which Okta re-reads on every evaluation, so the set moves as groups are created and renamed.`;
}

/** How many other spellings a case-variants sentence names before it counts the rest. */
const NAMED_VARIANTS = 3;

/**
 * The most characters of one attribute value a case-variants sentence prints.
 * A longer value is cut here and ends in an ellipsis, so one long tenant value
 * cannot flood the lint list. Counted in code points, so no character is split.
 */
export const VARIANT_VALUE_MAX_CHARS = 60;

/** A tenant value as a sentence prints it: whole, or cut at the cap with an ellipsis. */
function shownValue(value: string): string {
  const chars = Array.from(value);
  return chars.length > VARIANT_VALUE_MAX_CHARS
    ? `${chars.slice(0, VARIANT_VALUE_MAX_CHARS).join('')}…`
    : value;
}

const MEMBER = { one: 'member', other: 'members' };

/** Where a data-backed count was taken: "Among the 1,204 members of Sales". */
function scopeText(scope: PopulationScope): string {
  switch (scope.kind) {
    case 'group':
      return `Among the ${pluralize(scope.users, MEMBER)} of ${scope.groupName}`;
    case 'group-partial':
      return `In the ${pluralize(scope.users, MEMBER)} of ${scope.groupName} read before the read stopped`;
    case 'candidates':
      return `In the ${pluralize(scope.users, 'user')} the preview checked`;
  }
}

/** "1 user holds" / "3 users hold". */
function holders(count: number): string {
  return `${pluralize(count, 'user')} ${count === 1 ? 'holds' : 'hold'}`;
}

/** The case-variants sentence. */
function caseVariantsText(data: FindingOf<'case-variants'>['data']): string {
  const { attribute, literal, exact, variants, scope } = data;
  const named = variants
    .slice(0, NAMED_VARIANTS)
    .map(({ value, count }) => `“${shownValue(value)}” (${pluralize(count, 'user')})`);
  const rest = variants.slice(NAMED_VARIANTS);
  if (rest.length > 0) {
    const restUsers = rest.reduce((sum, { count }) => sum + count, 0);
    named.push(`${pluralize(rest.length, 'other spelling')} (${pluralize(restUsers, 'user')})`);
  }
  // The literal is capped too: every variant is the literal's length, give or take case folding.
  const shownLiteral = shownValue(literal);
  const exactText =
    exact === 0
      ? `no user holds “${shownLiteral}” exactly`
      : `${holders(exact)} “${shownLiteral}” exactly`;
  return `This comparison is case-sensitive, so it misses values of user.${attribute} spelled in another case. ${scopeText(scope)}, ${exactText}, and these differ only in case: ${named.join(', ')}.`;
}

/** The zero-matches sentence. */
function zeroMatchesText(data: FindingOf<'zero-matches'>['data']): string {
  const { scope } = data;
  if (scope.kind === 'group') {
    return `No member of ${scope.groupName} matches this clause. The preview read all ${pluralize(scope.users, MEMBER)} of it.`;
  }
  const { users } = scope;
  const head = 'No user in the org matches this clause.';
  return users === 0
    ? `${head} The preview’s search returns every user who could, and it returned none.`
    : `${head} The preview’s search returns every user who could, and none of those ${pluralize(users, 'user')} does.`;
}

/** A group as a sentence names it: its name when known, else its id, said as an id. */
function groupPhrase(groupId: string, resolveGroupName?: GroupNameResolver): string {
  const name = resolveGroupName?.(groupId);
  return name ? `“${name}”` : `group ${groupId}`;
}

/** "another active rule" / "3 other active rules". */
function otherRules(count: number, qualifier: string): string {
  return count === 1 ? `another ${qualifier} rule` : `${count} other ${qualifier} rules`;
}

/**
 * The sentence for a finding.
 *
 * @param finding - A finding from `lint`.
 * @param resolveGroupName - Names a group id; an unnamed id is printed as an id.
 * @returns A complete, non-empty sentence (or two).
 */
export function lintCopy(finding: Finding, resolveGroupName?: GroupNameResolver): string {
  switch (finding.code) {
    case 'empty':
      return 'The condition is empty. A rule needs a condition to evaluate.';
    case 'parse-error':
      return finding.data.index === null
        ? 'Not a valid expression. The parser reported no position.'
        : 'Not a valid expression. Parsing stops at the location shown.';
    case 'too-long':
      return `This panel reads conditions up to ${finding.data.parseCap.toLocaleString()} characters. This one is ${finding.data.length.toLocaleString()}, so the panel does not read it.`;
    case 'list-square-brackets':
      return 'Okta writes a list in braces, like {"a", "b"}. Square brackets are not list syntax in Okta’s expression language; there they read one item by position.';
    case 'not-a-boolean':
      return NOT_A_BOOLEAN_TEXT[finding.data.shape];
    case 'refused-function': {
      const { function: fn, reason } = finding.data;
      return reason === 'okta-rejects-in-group-rule'
        ? `${fn} cannot be used here: ${REFUSAL_TEXT[reason]}`
        : `The builder does not support ${fn}: ${REFUSAL_TEXT[reason]}`;
    }
    case 'arg-count': {
      const { function: fn, argCount, arity } = finding.data;
      return `${fn} takes ${arityText(arity)}, and this call passes ${pluralize(argCount, 'argument')}.`;
    }
    case 'arg-type-mismatch': {
      const { function: fn, index, expected, actual } = finding.data;
      return `Argument ${index + 1} of ${fn} takes ${TYPE_PHRASE[expected]}, and this argument is ${TYPE_PHRASE[actual]}.`;
    }
    case 'source-outside-surface':
      return `This reads from ${finding.data.source}, which a group-rule condition cannot read: a condition reads user attributes only, and Okta does not resolve app or session values in one.`;
    case 'compare-type-mismatch': {
      const { left, right } = finding.data;
      return `This comparison’s left side is ${TYPE_PHRASE[left]} and its right side is ${TYPE_PHRASE[right]}.`;
    }
    case 'unevaluable-here':
      return `The preview cannot answer for this clause. ${unevaluableReasonText(finding.data.reasonCode)}`;
    case 'unknown-attribute': {
      const { attribute, suggestion } = finding.data;
      const head = `user.${attribute} is not an attribute of the org’s default user profile.`;
      return suggestion === null ? head : `${head} The schema has user.${suggestion}.`;
    }
    case 'list-attribute-equality': {
      const { attribute, operator } = finding.data;
      return `user.${attribute} has schema type array (a list), and this clause compares it with ${operator === 'eq' ? '==' : '!='} against a single value. To test whether the list holds a value, use Arrays.contains.`;
    }
    case 'boolean-string-mismatch': {
      const { attribute, attributeType, literal } = finding.data;
      return attributeType === 'boolean'
        ? `user.${attribute} has schema type boolean, and this clause compares it with the string "${literal}".`
        : `user.${attribute} has schema type string, and this clause compares it with the boolean ${literal}, not the string "${literal}".`;
    }
    case 'number-string-mismatch': {
      const { attribute, attributeType } = finding.data;
      return attributeType === 'string'
        ? `user.${attribute} has schema type string, and this clause compares it with a number.`
        : `user.${attribute} has schema type ${attributeType}, and this clause compares it with a string.`;
    }
    case 'name-based-group-reference': {
      const { function: fn, match } = finding.data;
      const head = nameBasedReferenceText(fn);
      if (!match.counted) {
        return `${head} The panel does not count its matches: ${UNCOUNTED_TEXT[match.reason]}.`;
      }
      const count = match.groupIds.length;
      return count === 0
        ? `${head} It matches no groups today.`
        : `${head} It matches ${pluralize(count, 'group')} today.`;
    }
    case 'cascade-upstream':
      return `${groupPhrase(finding.data.groupId, resolveGroupName)}, which this condition reads, is a target of ${otherRules(finding.data.ruleIds.length, 'active')}, so that output feeds this rule. The panel follows this one hop.`;
    case 'cascade-downstream':
      return `${groupPhrase(finding.data.groupId, resolveGroupName)}, which this rule adds users to, is read by the condition of ${otherRules(finding.data.ruleIds.length, 'active')}, so this rule’s output feeds them. The panel follows this one hop.`;
    case 'duplicate-condition':
      return finding.data.ruleIds.length === 1
        ? 'Another rule carries this same condition.'
        : `${finding.data.ruleIds.length} other rules carry this same condition.`;
    case 'name-empty':
      return 'The rule name is blank.';
    case 'name-too-long':
      return `The rule name is ${pluralize(finding.data.length, 'character')}. Okta allows at most ${finding.data.limit}.`;
    case 'name-taken':
      return finding.data.ruleIds.length === 1
        ? 'Another rule already has this name (names are compared ignoring case).'
        : `${finding.data.ruleIds.length} other rules already have this name (names are compared ignoring case).`;
    case 'targets-none':
      return 'The rule adds users to no group.';
    case 'targets-over-limit':
      return `The rule targets ${pluralize(finding.data.count, 'group')}. Okta allows at most ${finding.data.limit}.`;
    case 'case-variants':
      return caseVariantsText(finding.data);
    case 'zero-matches':
      return zeroMatchesText(finding.data);
  }
}

/**
 * The label on a finding's fix button.
 *
 * @param finding - A finding that carries a fix.
 * @returns The button's words, or `null` when the finding has no fix.
 */
export function fixLabel(finding: Finding): string | null {
  if (!finding.fix) return null;
  switch (finding.fix.code) {
    case 'double-equals':
      return 'Use == to compare';
    case 'remove-clause':
      return 'Remove this clause';
    case 'replace-attribute':
      return finding.code === 'unknown-attribute' && finding.data.suggestion !== null
        ? `Use user.${finding.data.suggestion}`
        : 'Use the schema attribute';
    case 'use-arrays-contains':
      return 'Use Arrays.contains';
    case 'unquote-boolean':
      return 'Compare with the boolean';
    case 'quote-boolean':
      return 'Compare with the string';
    case 'unquote-number':
      return 'Compare with the number';
    case 'quote-number':
      return 'Compare with the string';
    case 'pin-to-group-ids': {
      const count =
        finding.code === 'name-based-group-reference' && finding.data.match.counted
          ? finding.data.match.groupIds.length
          : 0;
      return count === 1 ? 'Pin to this group' : `Pin to these ${count} groups`;
    }
    case 'ignore-case':
      return 'Ignore case';
    case 'use-braces':
      return 'Write the list in braces';
  }
}
