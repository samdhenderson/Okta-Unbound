/**
 * @module shared/rules/ruleConditionFacts
 * @description What Okta does when a group rule's condition is written or evaluated: the
 * facts the rule builder states or withholds, as typed constants so copy branches on a fact,
 * never on a sentence.
 *
 * @remarks
 * - It is the sibling of `ruleTargetFacts.ts`, with one difference: these answers are not
 *   all booleans (a status set, a length, an error shape), so each fact carries a `state`
 *   that is either `pending` or `verified` with its value.
 * - A pending fact keeps the feature it gates withheld, and its copy names the absence.
 *   Every copy variant lives here, so recording a verified answer is a one-value change and
 *   no sentence moves.
 * - Only a live-org check by the maintainer moves a fact to `verified`. To record one, run
 *   its `howToVerify` steps in a test org and set `state` to
 *   `{ status: 'verified', value, verifiedOn: 'YYYY-MM-DD' }`.
 * - A claim from the design handoff or a support article is context in `question`, not a
 *   verification. One exception stands: `defaultStatusScope` was recorded on the
 *   maintainer's instruction from Okta's support article, with no live check; its `question`
 *   says so.
 *
 * @see docs/rule-builder.md
 */

import type { UserStatus } from '../types';

/** A fact's state: not yet checked against a live org, or checked with its answer. */
export type FactState<T> =
  | { readonly status: 'pending' }
  | { readonly status: 'verified'; readonly value: T; readonly verifiedOn: string };

/** One Okta behaviour the builder depends on, and how to settle it. */
export interface RuleConditionFact<T> {
  /** The question, with any unverified claim about its answer named as such. */
  readonly question: string;
  /** What in the builder stays withheld until the fact is verified. */
  readonly gates: string;
  /** Exact steps against a test org: endpoint, payload shape, what to observe. */
  readonly howToVerify: readonly string[];
  /** Pending, or verified with the observed answer. */
  readonly state: FactState<T>;
}

/** When Okta removes a rule-granted member who stops matching an edited condition. */
export type NonMatchingRemoval = 'removed-on-reactivate' | 'removed-on-next-user-update' | 'kept';

/** Whether Okta accepts `user.getInternalProperty("status")` in a rule, and what it returns. */
export type InternalStatusSupport =
  | { readonly accepted: true; readonly values: readonly UserStatus[] }
  | { readonly accepted: false };

/** Whether Okta refuses a rule targeting a group that holds admin roles, and how. */
export type AdminTargetOutcome =
  | { readonly rejected: true; readonly httpStatus: number; readonly errorCode: string }
  | { readonly rejected: false };

/** How `search=profile.x eq "v"` on `/api/v1/users` treats letter case. */
export type SearchEqCase = 'case-sensitive' | 'case-insensitive';

/**
 * What `search=profile.x pr` on `/api/v1/users` does with a string attribute
 * written as `""`. The rule evaluator reads `""` as set (`"" != null`), so `pr`
 * bounds an "is set" clause only when it returns that user or Okta never keeps
 * `""` at all.
 */
export type SearchPresentEmptyString =
  /** Okta stores `""` as no value: the user reads back without the attribute. */
  | 'stored-as-absent'
  /** Okta keeps `""`, and `pr` returns the user. */
  | 'present-matches-empty'
  /** Okta keeps `""`, and `pr` does not return the user. */
  | 'present-skips-empty';

/** The shape of {@link RULE_CONDITION_FACTS}; a test or story varies one entry. */
export interface RuleConditionFacts {
  readonly conditionEditRemovesNonMatching: RuleConditionFact<NonMatchingRemoval>;
  readonly defaultStatusScope: RuleConditionFact<readonly UserStatus[]>;
  readonly getInternalPropertyStatus: RuleConditionFact<InternalStatusSupport>;
  readonly putAcceptsExpressionChange: RuleConditionFact<boolean>;
  readonly expressionLengthLimit: RuleConditionFact<number>;
  readonly adminGroupTargetRejected: RuleConditionFact<AdminTargetOutcome>;
  readonly userSearchEqCaseSensitivity: RuleConditionFact<SearchEqCase>;
  readonly userSearchEqMatchesArrayElement: RuleConditionFact<boolean>;
  readonly userSearchPresentEmptyString: RuleConditionFact<SearchPresentEmptyString>;
  readonly userSearchPresentZeroFalse: RuleConditionFact<boolean>;
  readonly groupSearchCoversEveryType: RuleConditionFact<boolean>;
  readonly stringEndsWithAccepted: RuleConditionFact<boolean>;
  readonly anyGroupNameAccepted: RuleConditionFact<boolean>;
  readonly signInDeviceProfileAccepted: RuleConditionFact<boolean>;
  readonly signInNullOutcome: RuleConditionFact<SignInNullOutcome>;
  readonly signInExpressionLengthLimit: RuleConditionFact<number>;
  readonly oieListReceiverAccepted: RuleConditionFact<boolean>;
}

/**
 * What an app sign-in rule does when its custom expression reads a property
 * with no value, or a method throws (`null.toLowerCase()`, a failed
 * `toInteger()`): the rule does not match, sign-in is denied, or Okta reports
 * an error. SpEL throws; what Okta does with the throw is Okta's.
 */
export type SignInNullOutcome = 'rule-does-not-match' | 'sign-in-denied' | 'error';

/**
 * The functions the panel knows that Okta's expression reference does not
 * list, each with the fact that settles whether a group rule may use it. The
 * sentence editor reads a condition written with one, and offers it only once
 * its fact is verified true (`builder/sentence/availability`).
 */
export const UNDOCUMENTED_FUNCTION_FACTS = {
  'String.endsWith': 'stringEndsWithAccepted',
  isMemberOfAnyGroupName: 'anyGroupNameAccepted',
} as const satisfies Readonly<Record<string, keyof RuleConditionFacts>>;

/** A function Okta's reference does not list ({@link UNDOCUMENTED_FUNCTION_FACTS}). */
export type UndocumentedFunction = keyof typeof UNDOCUMENTED_FUNCTION_FACTS;

const PENDING = { status: 'pending' } as const;

/**
 * The facts the rule builder rests on. All but `defaultStatusScope` are pending; see the
 * module remarks for how one becomes verified.
 */
export const RULE_CONDITION_FACTS: RuleConditionFacts = {
  conditionEditRemovesNonMatching: {
    question:
      'After a condition PUT and reactivation, does Okta remove people the rule added who no longer match — at reactivation, only at their next profile update, or never?',
    gates:
      'The preview\'s "would leave" tile. Losses stay withheld unless this is verified as removed-on-reactivate.',
    howToVerify: [
      'In a test org create group "FAKE Cond Edit" (00gFAKE…) and two users, A and B, both with profile.department "FakeDeptA"; give only A profile.title "FakeTitleX".',
      'POST /api/v1/groups/rules with conditions.expression.value `user.department == "FakeDeptA"` and actions.assignUserToGroups.groupIds ["00gFAKE…"]; POST …/lifecycle/activate.',
      'Wait until GET /api/v1/groups/00gFAKE…/users?expand=group-rules lists A and B, each with this rule in _embedded["group-rules"].',
      'POST …/lifecycle/deactivate; PUT /api/v1/groups/rules/{ruleId} with the full rule body and expression `user.department == "FakeDeptA" AND user.title == "FakeTitleX"`; POST …/lifecycle/activate.',
      'Without touching B, re-read the members over several minutes and check the System Log for group.user_membership.remove on B. B gone → removed-on-reactivate.',
      'If B is still a member, update an unrelated attribute on B (POST /api/v1/users/{B} with profile.nickName "FakeNick") and re-read. B gone now → removed-on-next-user-update; B still present → kept.',
    ],
    state: PENDING,
  },
  defaultStatusScope: {
    question:
      'Which user statuses does a rule with no status clause add? Recorded on the maintainer’s instruction (2026-10-06) from Okta’s support article "Group Rule Restrictions", not from a live check: it says rules do not run against Deactivated (DEPROVISIONED) or Deleted users and do run against Locked Out, Staged, Suspended, Password Reset (RECOVERY) and Pending User Action (PROVISIONED). It does not name ACTIVE or PASSWORD_EXPIRED; both are included here as every status but DEPROVISIONED. The design handoff claimed ACTIVE only.',
    gates: 'The preview step-down row "not in status scope" and the "would be members" total.',
    howToVerify: [
      'Create one user per status, all with profile.department "FakeDeptStatus" and user@example.com-style logins: STAGED (POST /api/v1/users?activate=false), PROVISIONED (POST /api/v1/users?activate=true, no credentials), ACTIVE (with a password), SUSPENDED (activate, then POST …/lifecycle/suspend), RECOVERY (POST …/lifecycle/reset_password?sendEmail=false), PASSWORD_EXPIRED (POST …/lifecycle/expire_password), DEPROVISIONED (POST …/lifecycle/deactivate). LOCKED_OUT needs failed sign-ins up to the org lockout policy; record it as not checked if it cannot be produced.',
      'Create group "FAKE Status Scope" (00gFAKE…) and a rule `user.department == "FakeDeptStatus"` targeting it; activate.',
      'Wait, then GET /api/v1/groups/00gFAKE…/users?limit=200 and record the status of every member. The value is exactly the set of statuses that appear.',
    ],
    state: {
      status: 'verified',
      value: [
        'ACTIVE',
        'STAGED',
        'PROVISIONED',
        'RECOVERY',
        'LOCKED_OUT',
        'PASSWORD_EXPIRED',
        'SUSPENDED',
      ],
      verifiedOn: '2026-10-06',
    },
  },
  getInternalPropertyStatus: {
    question:
      'Does Okta accept `user.getInternalProperty("status")` in a group rule condition, and which status strings does it return? The rule evaluator does not support getInternalProperty today, so any condition using it reads unevaluable.',
    gates:
      'The status-scope picker (omitted while pending), evaluator support for the call (S0.7), and the getInternalProperty misuse lint.',
    howToVerify: [
      'POST /api/v1/groups/rules (inactive) with expression `user.getInternalProperty("status") == "ACTIVE"` targeting a test group 00gFAKE…. Record 200, or the 400 errorCode and errorCauses.',
      'If accepted, create one such rule per status string against the users from defaultStatusScope, activate each, and record which users each rule adds. A status string no user matches under any rule is not in the value.',
      'Also POST a rule with `user.status == "ACTIVE"` and record whether Okta accepts it and whether it reads the account status: the evaluator resolves user.status to the top-level status field today.',
    ],
    state: PENDING,
  },
  putAcceptsExpressionChange: {
    question:
      'Does PUT /api/v1/groups/rules/{id} on an INACTIVE rule accept a changed conditions.expression.value and store it as sent?',
    gates:
      'Saving a changed condition onto an existing rule. While pending the builder offers Copy, not Save, for an existing rule.',
    howToVerify: [
      'POST /api/v1/groups/rules with expression `user.department == "FakeDeptA"` targeting 00gFAKE…; leave it INACTIVE.',
      'GET the rule, then PUT the full body back with conditions.expression.value `user.department == "FakeDeptB"`.',
      'GET again and compare conditions.expression.value byte for byte with what was sent: true only if it is identical.',
      'Repeat the PUT against the same rule while ACTIVE and record the status code and errorCode, so the builder can name that refusal.',
    ],
    state: PENDING,
  },
  expressionLengthLimit: {
    question:
      'What is the longest conditions.expression.value Okta accepts, and is it counted in characters or UTF-8 bytes? The design handoff names 4096; no Okta source has been checked.',
    gates:
      'The length lint. While pending it states the length and that the limit is not checked; it never blocks Save.',
    howToVerify: [
      'POST /api/v1/groups/rules (inactive) with expression `user.department == "AAAA…"`, padding the literal so the whole expression is exactly L characters.',
      'Binary-search L between 1024 and 65536; record the largest accepted L and the 400 errorCode and errorCauses just above it.',
      'Repeat at the boundary with the padding in "é" (2 bytes in UTF-8): a lower character limit means the limit counts bytes. Record the value in characters, noting bytes here if so.',
      'Delete every probe rule.',
    ],
    state: PENDING,
  },
  adminGroupTargetRejected: {
    question:
      'Does Okta reject a rule whose targets include a group holding admin roles, and with what error? Okta documents that rules cannot assign users to admin groups; the error shape is undocumented.',
    gates:
      "The admin-group save preflight (GET /api/v1/groups/{id}/roles for added targets). The roles are stated as read; Okta's response to them is withheld while pending.",
    howToVerify: [
      'Create group "FAKE Admin Target" (00gFAKE…) and POST /api/v1/groups/00gFAKE…/roles with {"type": "READ_ONLY_ADMIN"}.',
      'POST /api/v1/groups/rules targeting it; record the status code, errorCode, errorSummary and errorCauses.',
      'Also deactivate an existing test rule and PUT it with this group added to actions.assignUserToGroups.groupIds; record the same fields.',
      'Remove the role (DELETE /api/v1/groups/00gFAKE…/roles/{roleId}) and delete the group.',
    ],
    state: PENDING,
  },
  userSearchEqCaseSensitivity: {
    question:
      'Does GET /api/v1/users?search=profile.x eq "v" match case exactly? The rule evaluator treats a rule\'s == as case-sensitive.',
    gates:
      'Candidate search for case-folded clauses (String.toLowerCase on the attribute). While pending those conditions preview only within a chosen group.',
    howToVerify: [
      'Create two users with profile.department "FakeCaseDept" and "fakecasedept".',
      'GET /api/v1/users?search=profile.department eq "FakeCaseDept" and record which of the two come back. Both → case-insensitive; only the first → case-sensitive.',
      'Repeat with sw "FakeCase" and record whether it agrees with eq.',
      'Also test the evaluator\'s assumption with a rule `user.department == "FakeCaseDept"`: if it adds both users, a rule\'s == ignores case and the evaluator is wrong — file that as an issue.',
    ],
    state: PENDING,
  },
  userSearchEqMatchesArrayElement: {
    question:
      'Does GET /api/v1/users?search=profile.arr eq "v" return every user whose array attribute holds "v" as one of its elements? The rule evaluator\'s Arrays.contains is strict element membership.',
    gates:
      'Candidate search for Arrays.contains(user.arr, "v"). While pending those conditions preview only within a chosen group.',
    howToVerify: [
      'In a test org add a custom string-array attribute fakeRoles to the default user schema (POST /api/v1/meta/schemas/user/default, items.type "string").',
      'Create three users: A with fakeRoles ["FakeRoleA", "FakeRoleB"], B with ["FakeRoleB"], C with no fakeRoles.',
      'GET /api/v1/users?search=profile.fakeRoles eq "FakeRoleA" and record who comes back. A returned → continue; A missing → verified false, and stop.',
      'Repeat with eq "FakeRoleB". Both A and B returned → verified true; A missing → verified false (only the first element is searched).',
    ],
    state: PENDING,
  },
  userSearchPresentEmptyString: {
    question:
      'Does GET /api/v1/users?search=profile.x pr return a user whose string attribute is "" — or does Okta never store "" at all? The rule evaluator reads "" as set.',
    gates:
      'Candidate search for an "is set" clause (user.x != null) on a string attribute. While pending those conditions preview only within a chosen group.',
    howToVerify: [
      'In a test org create a user with profile.nickName "FakeNick", then POST /api/v1/users/{id} with profile.nickName "".',
      'GET /api/v1/users/{id}. If profile.nickName is absent or null → stored-as-absent, and stop.',
      'Otherwise GET /api/v1/users?search=profile.nickName pr and look for the user. Returned → present-matches-empty; not returned → present-skips-empty.',
    ],
    state: PENDING,
  },
  userSearchPresentZeroFalse: {
    question:
      'Does GET /api/v1/users?search=profile.x pr return a user whose number attribute is 0, or whose boolean attribute is false? The rule evaluator reads both as set. SCIM counts them as values; Okta only documents pr as "has a non-empty value".',
    gates:
      'Candidate search for an "is set" clause (user.x != null) on a number, integer or boolean attribute. While pending those conditions preview only within a chosen group.',
    howToVerify: [
      'In a test org add custom attributes fakeCount (integer) and fakeFlag (boolean) to the default user schema (POST /api/v1/meta/schemas/user/default).',
      'Create user A with fakeCount 0 and fakeFlag false, and user B with neither set. GET /api/v1/users/{A} and confirm both values read back as 0 and false.',
      'GET /api/v1/users?search=profile.fakeCount pr, then GET /api/v1/users?search=profile.fakeFlag pr.',
      'A returned by both → verified true. A missing from either → verified false. B returned by either → pr does not mean "set"; file an issue.',
    ],
    state: PENDING,
  },
  groupSearchCoversEveryType: {
    question:
      'Does GET /api/v1/groups?search=profile.name eq "n" (no type clause) return groups of every type: OKTA_GROUP, APP_GROUP and BUILT_IN? isMemberOfGroupName matches across every group source, so the name-based preview needs all three.',
    gates:
      'Candidate rosters and the group context for isMemberOfGroupName, isMemberOfAnyGroupName, isMemberOfGroupNameStartsWith and isMemberOfGroupNameContains. While pending those conditions preview only within a chosen group.',
    howToVerify: [
      'In a test org pick one group of each type: an Okta group (create "FAKE Scope Okta"), an app group pushed from a directory or app (note its exact name), and the built-in Everyone group.',
      'For each, GET /api/v1/groups?search=profile.name eq "<exact name>" and record whether it is returned and its type.',
      'Repeat each with sw on the first four characters, and with co on a three-character run from the middle of the name.',
      'Every group returned by all three operators → verified true. Any type missing from any → verified false.',
    ],
    state: PENDING,
  },
  stringEndsWithAccepted: {
    question:
      'Does Okta accept `String.endsWith(user.x, "suffix")` in a group rule condition, and does a rule using it add exactly the users whose value ends with the suffix? Okta’s expression reference lists String.startsWith and String.stringContains but not String.endsWith; the evaluator implements it, which is not evidence Okta does. One fact per function, not one for every undocumented function: each is accepted or refused on its own, and a fact holds one answer.',
    gates:
      'Offering "ends with" and "does not end with" in the sentence editor. While pending, a condition already written with String.endsWith is read and shown, but neither operator is offered.',
    howToVerify: [
      'In a test org create users A with profile.email "a.fake@example.com" and B with profile.email "b.fake@example.org", and group "FAKE Ends With" (00gFAKE…).',
      'POST /api/v1/groups/rules (inactive) with expression `String.endsWith(user.email, "@example.com")` targeting 00gFAKE…. A 400 → verified false: record the errorCode and errorCauses, and stop.',
      'If accepted, POST …/lifecycle/activate and wait until GET /api/v1/groups/00gFAKE…/users lists the rule’s members. A listed and B not listed → verified true; anything else → verified false.',
      'Deactivate and delete the rule and the group.',
    ],
    state: PENDING,
  },
  anyGroupNameAccepted: {
    question:
      'Does Okta accept `isMemberOfAnyGroupName("a", "b")` in a group rule condition, and does a rule using it add exactly the users in a group with one of those names? Okta’s reference lists isMemberOfGroupName and isMemberOfAnyGroup but not isMemberOfAnyGroupName; the evaluator implements it, which is not evidence Okta does. Its own fact, apart from String.endsWith: the two are accepted or refused independently.',
    gates:
      'Offering membership of any group by name in the sentence editor. While pending, a condition already written with isMemberOfAnyGroupName is read and shown, but the choice is not offered.',
    howToVerify: [
      'In a test org create groups "FAKE Any Name A" and "FAKE Any Name B", users A (in the first) and B (in the second) and C (in neither), and target group "FAKE Any Name Target" (00gFAKE…).',
      'POST /api/v1/groups/rules (inactive) with expression `isMemberOfAnyGroupName("FAKE Any Name A", "FAKE Any Name B")` targeting 00gFAKE…. A 400 → verified false: record the errorCode and errorCauses, and stop.',
      'If accepted, POST …/lifecycle/activate and wait until GET /api/v1/groups/00gFAKE…/users lists the rule’s members. A and B listed and C not listed → verified true; anything else → verified false.',
      'Deactivate and delete the rule and the three groups.',
    ],
    state: PENDING,
  },
  signInDeviceProfileAccepted: {
    question:
      'Does Okta accept `device.profile.*` in an app sign-in policy rule’s custom expression? Okta’s Identity Engine EL reference says device.profile attributes work with federated claims only, while Okta’s help center uses `device.profile.registered == true && device.profile.managed == true` in app sign-in rules. The two are Okta’s own text and disagree.',
    gates:
      'Offering device attributes in the custom-expression editor. While pending, an expression already written with device.profile is read and shown, but no device attribute is offered.',
    howToVerify: [
      'In a test org open an app sign-in policy (an authentication policy with no apps assigned, 00pFAKE…).',
      'POST /api/v1/policies/00pFAKE…/rules with conditions.elCondition.condition `device.profile.registered == true && device.profile.managed == true`. A 400 → verified false: record the errorCode and errorCauses.',
      'A 200 → verified true. Delete the rule.',
    ],
    state: PENDING,
  },
  signInNullOutcome: {
    question:
      'When an app sign-in rule’s custom expression reads a property with no value or a method throws, what happens: the rule does not match, sign-in is denied, or Okta reports an error? SpEL throws on a method called on null; Okta documents no outcome for the throw.',
    gates:
      'Any line stating what a missing attribute does to a sign-in rule. While pending, no such line is shown.',
    howToVerify: [
      'In a test org, with a test user whose profile has no `nickName`, create an app sign-in rule at priority 0 on a test app: custom expression `user.profile.nickName.toLowerCase() == "x"`, action DENY; the next rule allows.',
      'Sign the test user in to the test app. Allowed by the next rule → rule-does-not-match; denied → sign-in-denied; an error page → error.',
      'Delete the rule.',
    ],
    state: PENDING,
  },
  signInExpressionLengthLimit: {
    question:
      'What is the longest custom expression Okta accepts in an app sign-in rule, and in what unit (characters or bytes)? Okta’s policy reference documents no limit.',
    gates:
      'A length check in the custom-expression editor. While pending, no length is checked or stated.',
    howToVerify: [
      'In a test org POST /api/v1/policies/00pFAKE…/rules with custom expressions of growing length built from `user.profile.department == "x" || …`.',
      'Record the longest accepted length, and confirm the unit with a multi-byte character in a literal.',
      'Delete the rules.',
    ],
    state: PENDING,
  },
  oieListReceiverAccepted: {
    question:
      'Does Okta accept a list literal as a method receiver in an app sign-in rule — `{"Sales", "Ops"}.contains(user.profile.department)` — and match it as SpEL does? SpEL calls the method on the inline list; Okta’s Identity Engine reference shows contains only on a property.',
    gates:
      'Offering "is one of" and "is not one of" in the custom-expression editor, which write that shape. While pending, an expression already written that way is read and shown, but neither operator is offered.',
    howToVerify: [
      'In a test org create users A with department "Sales" and B with department "Legal", and an app sign-in rule at priority 0 on a test app with custom expression `{"Sales", "Ops"}.contains(user.profile.department)`, action DENY. A 400 → verified false.',
      'Sign each user in to the test app. A denied and B allowed by the next rule → verified true; anything else → verified false.',
      'Delete the rule.',
    ],
    state: PENDING,
  },
};

/**
 * The operators an Identity Engine surface offers only once a fact is
 * verified true, each with that fact.
 */
export const OIE_OPERATOR_FACTS = {
  oneOf: 'oieListReceiverAccepted',
  notOneOf: 'oieListReceiverAccepted',
} as const satisfies Readonly<Record<string, keyof RuleConditionFacts>>;

/**
 * The note beside a condition written with a function Okta's reference does
 * not list.
 *
 * @param name - The function.
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @returns The named absence while pending, Okta's refusal once verified
 *   false, or `null` once verified true (the function is then offered like any other).
 */
export function undocumentedFunctionNote(
  name: UndocumentedFunction,
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string | null {
  const { state } = facts[UNDOCUMENTED_FUNCTION_FACTS[name]];
  if (state.status === 'pending') {
    return `Not offered: Okta’s expression reference does not list ${name}, and whether a group rule accepts it has not been verified. This condition is kept as written.`;
  }
  return state.value ? null : `Okta refuses ${name} in a group rule condition.`;
}

/**
 * The "would leave" line for people a condition edit drops.
 *
 * @param count - People this rule granted who no longer match.
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @returns The consequence once verified, else the named absence.
 */
export function nonMatchingConsequence(
  count: number,
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string {
  const { state } = facts.conditionEditRemovesNonMatching;
  if (state.status === 'pending') {
    return 'Who would leave: not predicted. What Okta does with existing members after a condition change has not been verified.';
  }
  const who = count === 1 ? '1 person' : `${count} people`;
  const lead = `${who} this rule added no longer ${count === 1 ? 'matches' : 'match'}`;
  switch (state.value) {
    case 'removed-on-reactivate':
      return `${lead} and ${count === 1 ? 'is' : 'are'} removed when the rule is reactivated.`;
    case 'removed-on-next-user-update':
      return `${lead}. Okta removes each one at their next profile update, not at reactivation.`;
    case 'kept':
      return `${lead} and ${count === 1 ? 'stays' : 'stay'} in their groups. Okta does not remove them.`;
  }
}

/**
 * The membership line on a confirm that saves a **new** condition when no count
 * of leavers was predicted: no preview was run, or the removal fact names a
 * behaviour the preview does not count. With a predicted count, use
 * {@link nonMatchingConsequence}.
 *
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @returns The consequence once verified, else the named absence and why.
 */
export function conditionEditConsequence(facts: RuleConditionFacts = RULE_CONDITION_FACTS): string {
  const { state } = facts.conditionEditRemovesNonMatching;
  if (state.status === 'pending') return nonMatchingConsequence(0, facts);
  switch (state.value) {
    case 'removed-on-reactivate':
      return 'People this rule added who do not match the new condition are removed when the rule is reactivated.';
    case 'removed-on-next-user-update':
      return 'People this rule added who do not match the new condition are removed at their next profile update, not at reactivation.';
    case 'kept':
      return 'People this rule already added stay in its groups. Okta does not remove them when the condition changes.';
  }
}

/**
 * The membership line on a confirm that writes a rule's **previous** condition
 * back, the undo of a condition edit. It speaks of the people the rule added
 * under the condition being replaced, since those are the ones a restore could
 * drop.
 *
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @returns The consequence once verified, else the named absence and why.
 */
export function conditionRestoreConsequence(
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string {
  const { state } = facts.conditionEditRemovesNonMatching;
  if (state.status === 'pending') {
    return 'Who leaves the rule’s groups: not stated. What Okta does with people a rule added after its condition changes has not been verified.';
  }
  switch (state.value) {
    case 'removed-on-reactivate':
      return 'People this rule added who do not match the previous condition are removed when the rule is reactivated.';
    case 'removed-on-next-user-update':
      return 'People this rule added who do not match the previous condition are removed at their next profile update, not at reactivation.';
    case 'kept':
      return 'People this rule already added stay in its groups. Okta does not remove them when the condition changes back.';
  }
}

/**
 * The step-down line for the status scope.
 *
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @returns The statuses rules reach once verified, else the named absence.
 */
export function statusScopeLine(facts: RuleConditionFacts = RULE_CONDITION_FACTS): string {
  const { state } = facts.defaultStatusScope;
  if (state.status === 'pending') {
    return 'Would be members: not predicted. Which user statuses Okta rules reach has not been verified.';
  }
  return `Okta rules add only users whose status is ${state.value.join(', ')}.`;
}

/**
 * The note on a condition that uses `user.getInternalProperty`.
 *
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @returns The note to show beside the clause.
 */
export function internalPropertyNote(facts: RuleConditionFacts = RULE_CONDITION_FACTS): string {
  const { state } = facts.getInternalPropertyStatus;
  if (state.status === 'pending') {
    return 'Not checked: this panel does not evaluate user.getInternalProperty().';
  }
  return state.value.accepted
    ? `user.getInternalProperty("status") returns one of ${state.value.values.join(', ')}.`
    : 'Okta refuses user.getInternalProperty() in a group rule condition.';
}

/**
 * Why Save is not offered for a changed condition on an existing rule.
 *
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @returns The sentence, or `null` when Save is offered and nothing is said.
 */
export function conditionSaveNotice(
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string | null {
  const { state } = facts.putAcceptsExpressionChange;
  if (state.status === 'pending') {
    return 'Saving a changed condition is not available yet: Okta accepting an in-place condition change has not been verified. Copy the expression instead.';
  }
  return state.value
    ? null
    : 'Okta does not change a saved rule’s condition in place. Create a new rule with this condition instead.';
}

/**
 * The length lint's message.
 *
 * @param length - The expression's length in characters.
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @returns The message, stating the limit only once verified.
 */
export function expressionLengthNote(
  length: number,
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string {
  const { state } = facts.expressionLengthLimit;
  if (state.status === 'pending') {
    return `This condition is ${length} characters. Okta’s maximum has not been verified, so it is not checked here.`;
  }
  return length > state.value
    ? `This condition is ${length} characters; Okta accepts at most ${state.value}.`
    : `This condition is ${length} of ${state.value} characters.`;
}

/**
 * The preflight line for an added target group that holds admin roles.
 *
 * @param groupName - The target group's display name.
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @returns The roles as read, plus Okta's response once verified.
 */
export function adminTargetNote(
  groupName: string,
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string {
  const { state } = facts.adminGroupTargetRejected;
  if (state.status === 'pending') {
    return `${groupName} has admin roles. Whether Okta accepts a rule that targets it has not been verified.`;
  }
  return state.value.rejected
    ? `${groupName} has admin roles. Okta refuses rules that target admin groups.`
    : `${groupName} has admin roles. Everyone this rule adds to it receives them.`;
}

/**
 * Whether a case-folded clause can be previewed by candidate search, and if not
 * the sentence saying so.
 *
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @returns `null` when search covers the clause, else why search cannot preview it.
 */
export function caseFoldedSearchNotice(
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string | null {
  const { state } = facts.userSearchEqCaseSensitivity;
  if (state.status === 'pending') {
    return 'Preview by search does not cover case-insensitive clauses yet: Okta search’s case handling has not been verified. Preview it within a chosen group.';
  }
  return state.value === 'case-insensitive'
    ? null
    : 'Okta user search matches case exactly, so a case-insensitive clause previews only within a chosen group.';
}
