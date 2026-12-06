/**
 * @module shared/rules/builder/lint/groupRefs
 * @description `name-based-group-reference`: a membership call that names groups by name,
 * prefix, substring or pattern rather than by id.
 *
 * @remarks
 * - Okta matches a name across every group source and re-reads it on every evaluation, so
 *   the set it means moves as groups are created and renamed.
 * - With the org's complete group list, the finding states how many groups the call matches
 *   today. It offers to pin the call to their ids: `isMemberOfGroup("id")` for one, and
 *   `isMemberOfAnyGroup("id1", "id2", …)` for several.
 * - Matching is case-sensitive, and a regex runs through the bounded engine
 *   (`shared/rules/safeRegex`), exactly as the evaluator matches them. The pinned call
 *   therefore answers the same as the original for every user today.
 *
 * @see docs/rule-builder.md
 */

import {
  asCallExpression,
  asLiteral,
  calleeNameOf,
  GROUP_MATCH_BY_FUNCTION,
} from '../../clauseShape';
import type { ClauseGroupMatch } from '../../clauseShape';
import { quoteLiteral } from '../../literal';
import { MAX_EXPRESSION_LENGTH, type SpannedExpression } from '../../ruleParser';
import { compileSafeRegex, matchCompiled } from '../../safeRegex';
import type { RuleDoc } from '../document';
import type { Finding, GroupNameMatch, LintContext } from './types';
import { walkNodes } from './walk';

/** A group as the lint reads it. */
type Group = { readonly id: string; readonly name: string };

/** The groups one argument matches, or `null` when the regex engine declined. */
function groupsMatching(
  match: Exclude<ClauseGroupMatch, 'id'>,
  argument: string,
  groups: readonly Group[],
): Group[] | null {
  switch (match) {
    case 'name':
      return groups.filter((group) => group.name === argument);
    case 'nameStartsWith':
      return groups.filter((group) => group.name.startsWith(argument));
    case 'nameContains':
      return groups.filter((group) => group.name.includes(argument));
    case 'nameRegex': {
      const program = compileSafeRegex(argument);
      if (program.kind === 'declined') return null;
      const matched: Group[] = [];
      for (const group of groups) {
        const result = matchCompiled(program, group.name);
        if (result.kind === 'declined') return null;
        if (result.matched) matched.push(group);
      }
      return matched;
    }
  }
}

/** What one name-based call matches, and whether pinning it is exact. */
function matchOf(
  match: Exclude<ClauseGroupMatch, 'id'>,
  call: { arguments: readonly SpannedExpression[] },
  groups: readonly Group[] | undefined,
): { match: GroupNameMatch; pinnable: boolean } {
  if (!groups) return { match: { counted: false, reason: 'no-group-list' }, pinnable: false };
  const values: string[] = [];
  for (const argument of call.arguments) {
    const value = asLiteral(argument)?.value;
    if (typeof value !== 'string') {
      return { match: { counted: false, reason: 'non-literal-argument' }, pinnable: false };
    }
    values.push(value);
  }
  const ids = new Set<string>();
  // An exact-name argument is pinned only when it names exactly one group.
  let everyNameSingle = true;
  for (const value of values) {
    const matched = groupsMatching(match, value, groups);
    if (matched === null) {
      return { match: { counted: false, reason: 'regex-declined' }, pinnable: false };
    }
    if (match === 'name' && matched.length !== 1) everyNameSingle = false;
    for (const group of matched) ids.add(group.id);
  }
  const groupIds = groups.filter((group) => ids.has(group.id)).map((group) => group.id);
  return {
    match: { counted: true, groupIds },
    pinnable: values.length > 0 && groupIds.length > 0 && everyNameSingle,
  };
}

/** The pinned call's text, or `null` when an id cannot be written as a literal. */
function pinnedCallText(groupIds: readonly string[]): string | null {
  const literals: string[] = [];
  for (const id of groupIds) {
    const quoted = quoteLiteral(id);
    if (!quoted.ok) return null;
    literals.push(quoted.text);
  }
  const callee = literals.length === 1 ? 'isMemberOfGroup' : 'isMemberOfAnyGroup';
  return `${callee}(${literals.join(', ')})`;
}

/**
 * `name-based-group-reference`, with the pin-to-ids fix when the group list
 * gives an exact answer: every argument a string literal, at least one group
 * matched, an exact-name argument matching exactly one group, and the pinned
 * text within the parse cap.
 *
 * @param ctx - The lint context; `groups` enables the count and the fix.
 * @returns One finding per name-based call.
 */
export function lintGroupNameReferences(doc: RuleDoc, ctx: LintContext): Finding[] {
  if (!doc.parse.ok) return [];
  const findings: Finding[] = [];
  walkNodes(doc.parse.ast, (node) => {
    const call = asCallExpression(node);
    const name = call ? calleeNameOf(call) : undefined;
    const kind = name === undefined ? undefined : GROUP_MATCH_BY_FUNCTION.get(name);
    if (!call || name === undefined || kind === undefined || kind === 'id') return;
    const { match, pinnable } = matchOf(
      kind,
      { arguments: call.arguments as SpannedExpression[] },
      ctx.groups,
    );
    const finding: Finding = {
      code: 'name-based-group-reference',
      severity: 'warning',
      span: node.span,
      data: { function: name, match },
    };
    const text = pinnable && match.counted ? pinnedCallText(match.groupIds) : null;
    const length =
      text === null ? Infinity : doc.source.length - (node.span[1] - node.span[0]) + text.length;
    findings.push(
      text !== null && length <= MAX_EXPRESSION_LENGTH
        ? {
            ...finding,
            fix: {
              code: 'pin-to-group-ids',
              patches: [{ start: node.span[0], end: node.span[1], text }],
            },
          }
        : finding,
    );
  });
  return findings;
}
