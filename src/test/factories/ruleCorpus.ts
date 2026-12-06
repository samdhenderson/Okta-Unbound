/**
 * @module test/factories/ruleCorpus
 * @description A corpus of Okta group-rule expressions and fake users for property tests over the
 * rule builder (rows, edits, printing).
 *
 * @remarks
 * - The expressions are read from the suites that already pin them rather than copied: every
 *   single-quoted string in the evaluator's parity table and the explainer's tests that reads
 *   like a rule, plus the demo org's rules and a handful of builder-specific shapes (word
 *   connectives, parentheses, deep nesting, status scope, text joined with `+`).
 * - Some of what the scan picks up does not parse. That is wanted, because projection must cope
 *   with it.
 * - Users are the parity table's attribute mix plus a slice of the demo org. Fakes only.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoRules } from '../../sidepanel/demo/snapshot';
import { demoUsers } from '../../sidepanel/demo/users';
import type { RuleGroupContext } from '../../shared/ruleEvaluator';
import type { OktaUser } from '../../shared/types';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** The suites whose expression literals the corpus reuses, relative to `src/`. */
const SOURCE_SUITES = [
  'shared/ruleEvaluator.parity.test.ts',
  'shared/rules/explainExpression.test.ts',
  'shared/rules/explainExpression.predicate.test.ts',
  'shared/rules/explainExpression.tree.test.ts',
  'shared/rules/explainExpression.negation.test.ts',
];

/** Shapes the builder must handle that the suites above do not lean on. */
const BUILDER_SHAPES = [
  'user.a == "x" and user.b == "y" or user.c == "z"',
  'user.a == "x" AND (user.b == "y" OR user.c == "z")',
  '(user.a == "x")and(user.b == "y")',
  '(user.department == "Engineering") && ((user.city == "London"))',
  'user.department == "Engineering" || user.title == "Developer" && user.headcount > 10',
  'user.a == 1 && (user.b == 2 || (user.c == 3 && (user.d == 4 || user.e == 5)))',
  '((user.a == 1 && user.b == 2) || user.c == 3) && user.d == 4',
  'user.department == "Engineering" && user.department == "Engineering" && user.city != "Austin"',
  'user.getInternalProperty("status") == "ACTIVE" && user.department == "Sales"',
  '"ACTIVE" != user.getInternalProperty("status")',
  'user.headcount > 3 ? true : false',
  'String.toLowerCase(String.removeSpaces(String.substringBefore(String.substringAfter(user.email, "@"), "."))) == "example"',
  'String.toLowerCase(user.department) == "engineering" || !String.startsWith(user.title, "Dev")',
  'not isMemberOfGroupName("Contractors") && user.isContractor',
  '!isMemberOfAnyGroup("00gFAKE00000000000A1", "00gFAKE00000000000A2") || user.city == "Berlin"',
  'isMemberOfGroupNameStartsWith("Eng") and isMemberOfGroupNameContains("ine")',
  'Arrays.contains(user.roles, "admin") && !Arrays.isEmpty(user.roles)',
  'user["cost center"] == "CC-9" && user.floor < 0',
  'user.firstName == user.lastName',
  'user.missing == null || user.isContractor == false',
  'user.firstName + " " + user.lastName == "Ada Lovelace"',
  'String.toLowerCase(user.firstName + user.lastName) == "adalovelace" && user.city != "Berlin"',
  '(user.firstName + "-") + user.lastName == "Ada-Lovelace" || user.department + "" == "Engineering"',
  'user.firstName + (" " + user.lastName) != "Grace Grace" && "<" + user.title + ">" == "<Developer>"',
  'user.firstName + 1 == "Ada1" || user.firstName + user.missing == "Ada"',
  '  user.department   ==  "Engineering"   ',
  '',
  'user.department ==',
];

/** Every single-quoted, escape-free string in a source file that reads like a rule. */
function ruleLiteralsIn(file: string): string[] {
  const text = readFileSync(resolve(SRC, file), 'utf8');
  const found: string[] = [];
  for (const match of text.matchAll(/'([^'\\\n]*)'/g)) {
    const literal = match[1];
    if (/user[.[]|isMemberOf|String\.|Arrays\./.test(literal)) found.push(literal);
  }
  return found;
}

/**
 * The corpus, deduplicated, in a stable order.
 *
 * @returns Rule expression texts. Most parse, some deliberately do not.
 */
export function ruleCorpusExpressions(): readonly string[] {
  const all = [
    ...SOURCE_SUITES.flatMap(ruleLiteralsIn),
    ...demoRules.map((rule) => rule.conditions?.expression?.value ?? ''),
    ...BUILDER_SHAPES,
  ];
  return [...new Set(all)];
}

/** The parity table's attribute mix, so every value type is reachable. */
const PARITY_STYLE_USERS: readonly OktaUser[] = [
  {
    id: '00uFAKECORPUS0000001',
    status: 'ACTIVE',
    profile: {
      login: 'user@example.com',
      email: 'user@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      department: 'Engineering',
      title: 'Developer',
      city: 'San Francisco',
      headcount: 42,
      isContractor: true,
      roles: ['admin', 'dev'],
      andy: null,
      floor: -1,
      'cost center': 'CC-9',
    },
  },
  {
    id: '00uFAKECORPUS0000002',
    status: 'SUSPENDED',
    profile: {
      login: 'Grace.Hopper@Example.com',
      email: 'Grace.Hopper@Example.com',
      firstName: 'Grace',
      lastName: 'Grace',
      department: 'ENGINEERING',
      title: 'Dev Lead',
      city: 'Berlin',
      headcount: 3,
      isContractor: false,
      roles: [],
      floor: 4,
      'cost center': 'cc-9',
    },
  },
  {
    id: '00uFAKECORPUS0000003',
    status: 'ACTIVE',
    profile: {
      login: 'nobody@example.com',
      email: 'nobody@example.com',
      firstName: 'No',
      lastName: 'Body',
    },
  },
];

/**
 * The users every edit is evaluated over: the parity mix plus every tenth demo
 * user.
 */
export const ruleCorpusUsers: readonly OktaUser[] = [
  ...PARITY_STYLE_USERS,
  ...demoUsers.filter((_, i) => i % 10 === 0),
];

/** A stable 32-bit hash, so group membership is deterministic per user. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * A complete group list for a user: every string literal any expression
 * passes to an `isMemberOf*` call becomes a group (its id and name both that
 * string), and the user is in roughly half of them — so membership rows can
 * answer both ways.
 *
 * @param user - The user.
 * @param expressions - The corpus the groups are drawn from.
 * @returns The user's group list.
 */
export function corpusGroupsFor(user: OktaUser, expressions: readonly string[]): RuleGroupContext {
  const names = new Set<string>();
  for (const expression of expressions) {
    for (const call of expression.matchAll(/isMemberOf\w*\(([^)]*)\)/g)) {
      for (const arg of call[1].matchAll(/"([^"]*)"/g)) names.add(arg[1]);
    }
  }
  return [...names]
    .filter((name) => hash(`${user.id}|${name}`) % 2 === 0)
    .map((name) => ({ id: name, name }));
}
