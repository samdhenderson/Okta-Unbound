/**
 * @module sidepanel/activity/activityReadPlan
 * @description What a view asks the System Log for once it reads less: the refined filter for
 * each scope, which leaves known noise out at the source, and the small bounded questions
 * (probes) behind the pictures. It is pure.
 *
 * @remarks
 * - The plain allowlist in `activityScope` stays the floor. A refined read Okta refuses
 *   (HTTP 400) is resent plain, so no view depends on an operator an org might not accept.
 * - Exclusions use `ne` on single-valued fields only, never on `target.*`, which is an array
 *   where `ne` would match every event.
 * - A "drop X unless it failed" rule is written `(eventType ne X or outcome.result ne
 *   "SUCCESS")`, so no exclusion needs `not(…)`.
 * - A category (an {@link ActivityKind} the reader chose) is sent as the kind's event types
 *   (`kindClause`), so a read's pages cover more time. The ladder a refusal walks down
 *   ({@link activityReadAttempts}) drops the category last.
 * - A read that answered without the category says so (`category: null`). The pane then picks
 *   the kind out of what was read and never presents an unfiltered read as filtered.
 *
 * @see docs/activity.md
 */
import { activityFilter, isSafeScope, type ActivityScope } from './activityScope';
import { kindEventTypes, type ActivityKind } from './activitySentences';
import { ORG_TOKEN_PATH } from './digest/eventFacts';

/** A bounded window of the System Log, both ends ISO 8601. */
export interface ActivityWindow {
  since: string;
  until: string;
}

/**
 * One small, bounded question for the System Log: a filter, a window and how
 * many events answer it. Used for probes ("the last failed sign-in") and for the
 * reads behind a picture ("background checks around this sign-in").
 */
export interface LogQuery {
  /** The caller's name for the answer. */
  key: string;
  /** The scheduler reason, shown in the activity bar. */
  reason: string;
  /** A built filter. Every id in it has passed its pattern. */
  filter: string;
  window: ActivityWindow;
  /** Events to read: 1 to 1,000, the System Log page size. */
  limit: number;
}

/** Which optional clauses a refined read may send. */
export interface RefineOptions {
  /** Send `debugContext.debugData.requestUri` clauses (the org has not refused them). */
  requestUri: boolean;
}

/** One read's filter and what it was built with. */
export interface ActivityReadPlan {
  filter: string;
  /** The filter is the refined one; a 400 should be answered by reading plain. */
  refined: boolean;
  /** The filter carries a `requestUri` clause, so the answer teaches the capability. */
  usesRequestUri: boolean;
  /** The category the filter asks Okta for; `null` when it asks for every kind. */
  category: ActivityKind | null;
}

/**
 * Which rung of the refusal ladder a read is ({@link activityReadAttempts}):
 * - `first`: the view's own filter, refined where it has one, as the org's
 *   capabilities allow.
 * - `without-request-uri`: the same without the `requestUri` clause. An answer
 *   here teaches that the org refuses the clause.
 * - `plain`: the scope's plain allowlist.
 * - `plain-without-category`: the plain allowlist with the category dropped;
 *   the kind is then picked out of what was read.
 */
export type ActivityReadStep = 'first' | 'without-request-uri' | 'plain' | 'plain-without-category';

/** One rung of the ladder: a plan and which rung it is. */
export interface ActivityReadAttempt extends ActivityReadPlan {
  step: ActivityReadStep;
}

/**
 * A kind as a System Log filter clause: its families (`sw`) and single types
 * (`eq`), or `null` for a kind with no positive form (`other`).
 *
 * @param kind - The category.
 */
export function kindClause(kind: ActivityKind): string | null {
  const types = kindEventTypes(kind);
  if (!types) return null;
  const clauses = [
    ...types.prefixes.map((prefix) => `eventType sw "${prefix}"`),
    ...types.exact.map((type) => `eventType eq "${type}"`),
  ];
  return clauses.length > 0 ? `(${clauses.join(' or ')})` : null;
}

/**
 * A plan narrowed to a category, or the plan as it was when the category has
 * no clause.
 */
function withCategory(plan: ActivityReadPlan, category: ActivityKind | null): ActivityReadPlan {
  const clause = category ? kindClause(category) : null;
  if (!category || !clause) return plan;
  return { ...plan, filter: `(${plan.filter}) and ${clause}`, category };
}

/**
 * The reads to try for a view's first page, in order: a 400 moves to the next.
 * The refined filter with the category; then without the `requestUri` clause
 * when it carried one; then the plain allowlist with the category; then the
 * plain allowlist alone when a category was sent. Rungs that would send the
 * same filter twice are dropped.
 *
 * @param scope - What to read.
 * @param refine - The clauses the org accepts, or `null` to read plain.
 * @param category - The kind chosen, or `null` for every kind.
 * @returns The rungs, or `[]` when the scope's id is unsafe.
 */
export function activityReadAttempts(
  scope: ActivityScope,
  refine: RefineOptions | null,
  category: ActivityKind | null,
): ActivityReadAttempt[] {
  const first = activityReadPlan(scope, refine);
  if (first === null) return [];
  const rungs: ActivityReadAttempt[] = [{ ...withCategory(first, category), step: 'first' }];
  const add = (plan: ActivityReadPlan | null, step: ActivityReadStep) => {
    if (plan && !rungs.some((rung) => rung.filter === plan.filter)) rungs.push({ ...plan, step });
  };
  if (first.usesRequestUri) {
    const without = activityReadPlan(scope, { requestUri: false });
    add(without && withCategory(without, category), 'without-request-uri');
  }
  const plain = activityReadPlan(scope, null);
  add(plain && withCategory(plain, category), 'plain');
  add(plain, 'plain-without-category');
  return rungs;
}

/** The token-endpoint clause, negated: not a background or refresh sign-in. */
const NOT_TOKEN_ENDPOINT = `debugContext.debugData.requestUri ne "${ORG_TOKEN_PATH}"`;

/** The token-endpoint clause: a background or refresh sign-in. */
const TOKEN_ENDPOINT = `debugContext.debugData.requestUri eq "${ORG_TOKEN_PATH}"`;

/** Keep an event type only when it did not succeed. */
const unlessFailed = (eventType: string) =>
  `(eventType ne "${eventType}" or outcome.result ne "SUCCESS")`;

/** The event types that answer "how did this person sign in, and was anything refused?". */
function signInFamilies(requestUri: boolean): string {
  const authentication = requestUri
    ? `(eventType sw "user.authentication." and ${NOT_TOKEN_ENDPOINT})`
    : 'eventType sw "user.authentication."';
  return (
    '(eventType sw "user.session." or eventType eq "user.account.lock" or ' +
    'eventType eq "user.mfa.okta_verify.deny_push" or ' +
    'eventType eq "application.policy.sign_on.deny_access" or ' +
    'eventType eq "app.generic.unauth_app_access_attempt" or ' +
    '(eventType eq "policy.evaluate_sign_on" and outcome.result eq "DENY") or ' +
    `${authentication})`
  );
}

/** A person's own sign-in events, left out of what they did to others. */
const OWN_SIGN_IN_TYPES = [
  'user.session.start',
  'user.session.end',
  'user.session.clear',
  'user.session.access_admin_app',
  'user.authentication.sso',
  'user.authentication.auth_via_mfa',
  'user.authentication.verify',
  'user.authentication.authenticate',
  'user.authentication.auth_via_IDP',
  'user.authentication.auth_via_richclient',
  'user.authentication.auth_via_AD_agent',
  'user.authentication.slo',
  'policy.evaluate_sign_on',
  'user.mfa.okta_verify.deny_push',
] as const;

/** Rule bookkeeping on a group: the rule ran. Its adds and removes are kept. */
const GROUP_NOISE_TYPES = [
  'group.user_membership.rule.evaluation',
  'group.user_membership.rule.trigger',
] as const;

/** Routine provisioning that only matters when it fails. */
const APP_ROUTINE_TYPES = [
  'application.provision.user.push',
  'application.provision.user.push_profile',
  'application.provision.user.sync',
] as const;

/**
 * The read for a scope: refined when `refine` is given, plain otherwise.
 *
 * @param scope - What to read.
 * @param refine - The clauses the org accepts, or `null` to read plain.
 * @returns The plan, or `null` when the scope's id is unsafe.
 * @remarks What each refined read leaves out:
 * - **Sign-ins**: token-endpoint sign-ins (desktop agents' background checks,
 *   token refreshes) when the org applies the `requestUri` clause; policy
 *   evaluations unless they denied.
 * - **Group**: rule evaluations and triggers; the adds and removes they cause stay.
 * - **App**: successful routine profile pushes and syncs; failed ones stay.
 * - **Done by**: the person's own sign-in events, which Sign-ins shows.
 */
export function activityReadPlan(
  scope: ActivityScope,
  refine: RefineOptions | null,
): ActivityReadPlan | null {
  const plain = activityFilter(scope);
  if (plain === null) return null;
  const asPlain = { filter: plain, refined: false, usesRequestUri: false, category: null };
  if (refine === null) return asPlain;
  const id = scope.id;
  switch (scope.by) {
    case 'user-signins':
      return {
        filter: `actor.id eq "${id}" and ${signInFamilies(refine.requestUri)}`,
        refined: true,
        usesRequestUri: refine.requestUri,
        category: null,
      };
    case 'user-doneby':
      return {
        filter: [plain, ...OWN_SIGN_IN_TYPES.map((type) => `eventType ne "${type}"`)].join(' and '),
        refined: true,
        usesRequestUri: false,
        category: null,
      };
    case 'group':
      return {
        filter: [plain, ...GROUP_NOISE_TYPES.map((type) => `eventType ne "${type}"`)].join(' and '),
        refined: true,
        usesRequestUri: false,
        category: null,
      };
    case 'app':
      return {
        filter: [plain, ...APP_ROUTINE_TYPES.map(unlessFailed)].join(' and '),
        refined: true,
        usesRequestUri: false,
        category: null,
      };
    default:
      // Changes to a user are folded, not filtered; investigations read everything.
      return asPlain;
  }
}

/**
 * Events read for one day of background checks: a five-minute agent writes 288
 * checks a day, with room for its failures.
 */
export const BACKGROUND_CHECKS_LIMIT = 300;

/**
 * A person's background sign-ins (token endpoint) in a window: the device
 * record behind the Sign-ins lanes. One `user.authentication.sso` per working
 * check, and every event of a failed one: a refused password writes only the
 * failed factor event.
 *
 * @param userId - The person.
 * @param window - The window; one day at most fits {@link BACKGROUND_CHECKS_LIMIT}.
 * @param limit - Events to read.
 * @returns The query, or `null` when the id is unsafe.
 */
export function backgroundChecksQuery(
  userId: string,
  window: ActivityWindow,
  limit = BACKGROUND_CHECKS_LIMIT,
): LogQuery | null {
  if (!isSafeScope({ by: 'user-signins', id: userId })) return null;
  return {
    key: 'background-checks',
    reason: 'Read background sign-ins',
    filter:
      `actor.id eq "${userId}" and ${TOKEN_ENDPOINT} and ` +
      `(eventType eq "user.authentication.sso" or outcome.result eq "FAILURE")`,
    window,
    limit,
  };
}

/** One full System Log page: the most one query reads. */
export const APP_SIGN_INS_LIMIT = 1000;

/**
 * Everyone who signed in to one app in a window, or was refused: one page of
 * `user.authentication.sso`, newest first. The answer says whether it reached
 * the window's start.
 *
 * @param appId - The app.
 * @param window - The window.
 * @returns The query, or `null` when the id is unsafe.
 */
export function appSignInsQuery(appId: string, window: ActivityWindow): LogQuery | null {
  if (!isSafeScope({ by: 'app', id: appId })) return null;
  return {
    key: 'app-sign-ins',
    reason: 'Read sign-ins to an app',
    filter: `target.id eq "${appId}" and eventType eq "user.authentication.sso"`,
    window,
    limit: APP_SIGN_INS_LIMIT,
  };
}

/** Events read for the org's sign-in trouble: one full page per read. */
export const SIGN_IN_TROUBLE_LIMIT = 1000;

/**
 * The org's sign-in trouble in a window: refused sign-ins and MFA, Okta Verify
 * pushes denied, lockouts, and the password changes read alongside them so a
 * change just before a refusal can be stated. Newest first; a busy org's day
 * takes more than one read, each moving the window's end back.
 *
 * @param window - The stretch to read.
 */
export function signInTroubleQuery(window: ActivityWindow): LogQuery {
  return {
    key: 'sign-in-trouble',
    reason: "Read the org's sign-in trouble",
    filter:
      '((eventType eq "user.session.start" or eventType eq "user.authentication.auth_via_mfa") and ' +
      'outcome.result eq "FAILURE") or eventType eq "user.mfa.okta_verify.deny_push" or ' +
      'eventType eq "user.account.lock" or eventType eq "user.account.update_password"',
    window,
    limit: SIGN_IN_TROUBLE_LIMIT,
  };
}

/**
 * A person's most recent failed sign-in in a window.
 *
 * @param userId - The person.
 * @param window - Usually the 90-day retention window.
 */
export function lastFailedSignInQuery(userId: string, window: ActivityWindow): LogQuery | null {
  if (!isSafeScope({ by: 'user-signins', id: userId })) return null;
  return {
    key: 'last-failed-sign-in',
    reason: 'Read the latest failed sign-in',
    filter: `actor.id eq "${userId}" and eventType eq "user.session.start" and outcome.result eq "FAILURE"`,
    window,
    limit: 1,
  };
}
