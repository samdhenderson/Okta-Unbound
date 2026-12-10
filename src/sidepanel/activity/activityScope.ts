/**
 * @module sidepanel/activity/activityScope
 * @description What an Activity read asks the System Log for: the scope (whose activity, seen
 * how) and the SCIM `filter` that answers it. It is pure.
 *
 * @remarks
 * - Every id is checked before it is interpolated into a filter. Ids arrive from Okta
 *   responses or from a pivot, so they are untrusted text, and a quote would end the filter's
 *   string literal.
 * - A scope whose id fails the check builds no filter (`null`), and the read is refused
 *   before any request.
 * - Every filter here is a positive allowlist of event families: the plain read, which every
 *   Okta org answers. `activityReadPlan` builds the refined read on top of it, which also
 *   leaves known noise out at the source.
 *
 * @see docs/activity.md
 */

/**
 * Whose activity, seen how. `subjectId` is the entity the sentences are written
 * about: the page's entity, or the actor of a *Done by* read.
 */
export type ActivityScope =
  /** Changes to an app's assignments and settings. */
  | { by: 'app'; id: string }
  /** Changes made to a user: memberships, assignments, lifecycle, account, factors. */
  | { by: 'user-about'; id: string }
  /** A user's sign-ins and app launches. */
  | { by: 'user-signins'; id: string }
  /** Everything an actor did. */
  | { by: 'actor'; id: string }
  /** What a person did to others: an actor's events without their own sign-ins. */
  | { by: 'user-doneby'; id: string }
  /** Every event from one client IP address. */
  | { by: 'ip'; id: string }
  /** Changes to a group: memberships, app assignments, its profile. */
  | { by: 'group'; id: string }
  /** Every event in one Okta request. */
  | { by: 'transaction'; id: string }
  /** Every event in one Okta session. */
  | { by: 'session'; id: string };

/** The scopes' `by` values. */
export type ActivityScopeBy = ActivityScope['by'];

/** An Okta entity id: alphanumeric only. */
const ENTITY_ID_PATTERN = /^[A-Za-z0-9]+$/;

/** The longest entity id accepted. An Okta id is 20 characters. */
const ENTITY_ID_MAX = 64;

/** An event type code such as `user.account.lock.limit`: lower-case segments, dot separated. */
const EVENT_TYPE_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+){1,8}$/;

/** The longest event type code accepted. */
const EVENT_TYPE_MAX = 100;

/**
 * Whether a value is an Okta entity id: 1 to 64 alphanumerics, nothing that could close a
 * filter's string literal. Anything read back from storage passes this before it is used.
 *
 * @param id - The candidate id; any type, since callers hand it untrusted input.
 */
export function isSafeEntityId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= ENTITY_ID_MAX && ENTITY_ID_PATTERN.test(id);
}

/**
 * Whether a value is an event type code, such as `user.mfa.attempt_bypass`.
 *
 * @param eventType - The candidate code; any type, since callers hand it untrusted input.
 */
export function isSafeEventType(eventType: unknown): eventType is string {
  return (
    typeof eventType === 'string' &&
    eventType.length <= EVENT_TYPE_MAX &&
    EVENT_TYPE_PATTERN.test(eventType)
  );
}

/**
 * A transaction or session id. Okta's request ids carry `-`, `_`, `.` and `@`
 * beside alphanumerics; nothing that could close a string literal is allowed.
 */
const TOKEN_ID_PATTERN = /^[A-Za-z0-9._@:-]+$/;

/** An IPv4 or IPv6 address: hex digits, dots and colons only, with a dot or a colon. */
const IP_PATTERN = /^(?=.*[.:])[0-9A-Fa-f:.]{2,45}$/;

/**
 * Whether a value may be interpolated into a filter as an IP address.
 *
 * @param ip - The address, from an event.
 */
export function isSafeIp(ip: string): boolean {
  return IP_PATTERN.test(ip);
}

/** The event families that change who has an app or how it is set up. */
const APP_FAMILIES =
  '(eventType sw "application." or eventType sw "group.application_assignment.")';

/** The event families that change a user. */
const USER_ABOUT_FAMILIES =
  '(eventType sw "group.user_membership." or eventType sw "application.user_membership." or ' +
  'eventType sw "user.lifecycle." or eventType sw "user.account." or eventType sw "user.mfa.")';

/** Sign-ins, app launches (`user.authentication.sso`) and lockouts. */
const USER_SIGNIN_FAMILIES =
  '(eventType sw "user.session." or eventType sw "user.authentication." or ' +
  'eventType eq "user.account.lock")';

/**
 * Whether a scope's id may be interpolated into a filter.
 *
 * @param scope - The scope to check.
 */
export function isSafeScope(scope: ActivityScope): boolean {
  if (scope.by === 'ip') return isSafeIp(scope.id);
  const pattern =
    scope.by === 'transaction' || scope.by === 'session' ? TOKEN_ID_PATTERN : ENTITY_ID_PATTERN;
  return pattern.test(scope.id);
}

/**
 * The System Log `filter` for a scope, or `null` when its id is unsafe.
 *
 * App changes leave sign-ins (`user.authentication.sso`) out at the source: they
 * also target the app and would bury every change on a busy app.
 *
 * @param scope - What to read.
 */
export function activityFilter(scope: ActivityScope): string | null {
  if (!isSafeScope(scope)) return null;
  const id = scope.id;
  switch (scope.by) {
    case 'app':
      return `target.id eq "${id}" and ${APP_FAMILIES}`;
    case 'user-about':
      return `target.id eq "${id}" and ${USER_ABOUT_FAMILIES}`;
    case 'user-signins':
      return `actor.id eq "${id}" and ${USER_SIGNIN_FAMILIES}`;
    case 'actor':
    case 'user-doneby':
      return `actor.id eq "${id}"`;
    case 'ip':
      return `client.ipAddress eq "${id}"`;
    case 'group':
      return `target.id eq "${id}"`;
    case 'transaction':
      return `transaction.id eq "${id}"`;
    case 'session':
      return `authenticationContext.externalSessionId eq "${id}"`;
  }
}

/** The request `reason` each scope's read is logged under. */
export const ACTIVITY_READ_REASON: Record<ActivityScopeBy, string> = {
  app: 'Read app activity',
  'user-about': 'Read user activity',
  'user-signins': 'Read user sign-ins',
  actor: 'Read actor activity',
  'user-doneby': 'Read what a user did',
  ip: 'Read activity from an IP address',
  group: 'Read group activity',
  transaction: 'Read request activity',
  session: 'Read session activity',
};

/**
 * A stable string for a scope: the identity an owed load latches on.
 *
 * @param scope - The scope.
 */
export function scopeKey(scope: ActivityScope): string {
  return `${scope.by}:${scope.id}`;
}

/** A pivot from one event to every event sharing one of its facts. */
export interface ActivityPivot {
  by: 'actor' | 'transaction' | 'session';
  id: string;
  /** What the pivot is about, for its heading: an actor's name, or the id. */
  label: string;
  /** The actor's `type`, so a person's pivot can open their own page. */
  actorType?: string | null;
}

/**
 * The scope a pivot reads.
 *
 * @param pivot - The pivot.
 */
export function pivotScope(pivot: ActivityPivot): ActivityScope {
  return { by: pivot.by, id: pivot.id };
}
