/**
 * @module sidepanel/activity/activitySentences
 * @description Each System Log event classified by kind and stated as a sentence written from
 * one point of view: the user's, the group's, the app's, or the actor's. It is pure.
 *
 * @remarks
 * - Kind and template are chosen from `eventType`, Okta's hierarchical code, never from
 *   `displayMessage`, which is copy.
 * - Entities in a sentence are picked from `target` by `type`, never by position, and returned
 *   as structured references so the renderer can link them. Names are tenant data, rendered as
 *   escaped React text.
 * - The subject is left out of its own sentence ("Added to Finance – AP" on the user's page,
 *   "Priya added" on the group's), which keeps a row about its page's entity.
 * - The actor is never in the sentence. It is the row's attribution chip, so the evidence
 *   stays in a typed field.
 *
 * @see docs/activity.md
 */
import type { SystemLogEvent } from '../../shared/schemas/okta';
import type { EntityType } from '../contexts/NavigationContext';
import { changedAttributes, entityLabel } from './digest/eventFacts';

/** What an event changed or recorded. */
export type ActivityKind =
  | 'membership'
  | 'access'
  | 'lifecycle'
  | 'account'
  | 'factors'
  | 'signin'
  | 'settings'
  | 'rules'
  | 'policies'
  | 'other';

/** Every kind, in filter-pill order. */
export const ACTIVITY_KINDS: readonly ActivityKind[] = [
  'membership',
  'access',
  'lifecycle',
  'account',
  'factors',
  'signin',
  'settings',
  'rules',
  'policies',
  'other',
];

/** Each kind's pill label. */
export const ACTIVITY_KIND_LABELS: Record<ActivityKind, string> = {
  membership: 'Memberships',
  access: 'Assignments',
  lifecycle: 'Status',
  account: 'Account',
  factors: 'Factors',
  signin: 'Sign-ins',
  settings: 'Settings',
  rules: 'Rules',
  policies: 'Policies',
  other: 'Other',
};

/** Whose point of view a sentence is written from. */
export type ActivityViewpoint = 'user' | 'group' | 'app' | 'actor';

/** An entity named in a sentence. `id` is `null` when the event did not carry one. */
export interface EntityRef {
  type: EntityType;
  id: string | null;
  name: string;
}

/** A sentence: literal text and entity references, in reading order. */
export type Sentence = ReadonlyArray<string | EntityRef>;

/** The target `type` values Okta uses, by the panel's entity type. */
const TARGET_TYPE: Record<'user' | 'group' | 'app', string> = {
  user: 'User',
  group: 'UserGroup',
  app: 'AppInstance',
};

/** The words standing in for an entity the event does not name. */
const UNNAMED: Record<'user' | 'group' | 'app', string> = {
  user: 'a person the event does not name',
  group: 'a group the event does not name',
  app: 'an app the event does not name',
};

/** The first target of one entity type, as a reference. An app is named by its label, not its catalog type. */
function ref(event: SystemLogEvent, type: 'user' | 'group' | 'app'): EntityRef {
  const target = event.target?.find((candidate) => candidate.type === TARGET_TYPE[type]);
  return { type, id: target?.id ?? null, name: entityLabel(target) ?? UNNAMED[type] };
}

/** The entities a template may name. */
interface Parts {
  user: EntityRef;
  group: EntityRef;
  app: EntityRef;
}

/** One event type's kind and sentence per point of view. `actor` is the fallback. */
interface Template {
  kind: ActivityKind;
  actor: (p: Parts) => Sentence;
  user?: (p: Parts) => Sentence;
  group?: (p: Parts) => Sentence;
  app?: (p: Parts) => Sentence;
}

/** A lifecycle verb for one subject type: "Activated" / "Activated Priya". */
function lifecycle(verb: string, of: 'user' | 'group' | 'app'): Template {
  return { kind: 'lifecycle', actor: (p) => [`${verb} `, p[of]], [of]: () => [verb] };
}

/** Templates by exact event type. */
const EXACT: Record<string, Template> = {
  'group.user_membership.add': {
    kind: 'membership',
    actor: (p) => ['Added ', p.user, ' to ', p.group],
    user: (p) => ['Added to ', p.group],
    group: (p) => [p.user, ' added'],
  },
  'group.user_membership.remove': {
    kind: 'membership',
    actor: (p) => ['Removed ', p.user, ' from ', p.group],
    user: (p) => ['Removed from ', p.group],
    group: (p) => [p.user, ' removed'],
  },
  'application.user_membership.add': {
    kind: 'access',
    actor: (p) => ['Assigned ', p.app, ' to ', p.user],
    user: (p) => ['Assigned ', p.app],
    app: (p) => ['Assigned to ', p.user],
  },
  'application.user_membership.remove': {
    kind: 'access',
    actor: (p) => ['Unassigned ', p.user, ' from ', p.app],
    user: (p) => ['Unassigned from ', p.app],
    app: (p) => ['Unassigned ', p.user],
  },
  'application.user_membership.update': {
    kind: 'access',
    actor: (p) => ['Changed the assignment of ', p.user, ' to ', p.app],
    user: (p) => ['Assignment to ', p.app, ' changed'],
    app: (p) => ['Assignment of ', p.user, ' changed'],
  },
  'group.application_assignment.add': {
    kind: 'access',
    actor: (p) => ['Assigned ', p.app, ' to group ', p.group],
    group: (p) => ['Assigned ', p.app],
    app: (p) => ['Assigned to group ', p.group],
  },
  'group.application_assignment.remove': {
    kind: 'access',
    actor: (p) => ['Unassigned group ', p.group, ' from ', p.app],
    group: (p) => ['Unassigned from ', p.app],
    app: (p) => ['Unassigned group ', p.group],
  },
  'group.application_assignment.update': {
    kind: 'access',
    actor: (p) => ['Changed the assignment of group ', p.group, ' to ', p.app],
    group: (p) => ['Assignment to ', p.app, ' changed'],
    app: (p) => ['Assignment of group ', p.group, ' changed'],
  },
  'application.lifecycle.create': lifecycle('Created', 'app'),
  'application.lifecycle.activate': lifecycle('Activated', 'app'),
  'application.lifecycle.deactivate': lifecycle('Deactivated', 'app'),
  'application.lifecycle.delete': lifecycle('Deleted', 'app'),
  'application.lifecycle.update': {
    kind: 'settings',
    actor: (p) => ['Changed the settings of ', p.app],
    app: () => ['Settings changed'],
  },
  'user.lifecycle.create': lifecycle('Created', 'user'),
  'user.lifecycle.activate': lifecycle('Activated', 'user'),
  'user.lifecycle.reactivate': lifecycle('Reactivated', 'user'),
  'user.lifecycle.deactivate': lifecycle('Deactivated', 'user'),
  'user.lifecycle.suspend': lifecycle('Suspended', 'user'),
  'user.lifecycle.unsuspend': lifecycle('Unsuspended', 'user'),
  'user.lifecycle.delete.initiated': lifecycle('Deleted', 'user'),
  'group.lifecycle.create': lifecycle('Created', 'group'),
  'group.lifecycle.delete': lifecycle('Deleted', 'group'),
  'user.account.update_profile': {
    kind: 'account',
    actor: (p) => ['Updated the profile of ', p.user],
    user: () => ['Profile updated'],
  },
  'user.account.reset_password': {
    kind: 'account',
    actor: (p) => ['Reset the password of ', p.user],
    user: () => ['Password reset'],
  },
  'user.account.update_password': {
    kind: 'account',
    actor: (p) => ['Changed the password of ', p.user],
    user: () => ['Password changed'],
  },
  'user.account.lock': {
    kind: 'account',
    actor: () => ['Account locked'],
    user: () => ['Account locked'],
  },
  'user.account.unlock': {
    kind: 'account',
    actor: (p) => ['Unlocked ', p.user],
    user: () => ['Account unlocked'],
  },
  'user.account.unlock_by_admin': {
    kind: 'account',
    actor: (p) => ['Unlocked ', p.user],
    user: () => ['Account unlocked'],
  },
  'user.mfa.factor.activate': {
    kind: 'factors',
    actor: () => ['Enrolled a factor'],
    user: () => ['Enrolled a factor'],
  },
  'user.mfa.factor.deactivate': {
    kind: 'factors',
    actor: (p) => ['Removed a factor from ', p.user],
    user: () => ['Factor removed'],
  },
  'user.mfa.factor.reset_all': {
    kind: 'factors',
    actor: (p) => ['Reset every factor of ', p.user],
    user: () => ['Every factor reset'],
  },
  'user.session.start': {
    kind: 'signin',
    actor: () => ['Signed in to Okta'],
    user: () => ['Signed in to Okta'],
  },
  'user.session.end': {
    kind: 'signin',
    actor: () => ['Signed out of Okta'],
    user: () => ['Signed out of Okta'],
  },
  'user.authentication.sso': {
    kind: 'signin',
    actor: (p) => ['Opened ', p.app],
    user: (p) => ['Opened ', p.app],
    app: (p) => ['Opened by ', p.user],
  },
  'user.authentication.auth_via_mfa': {
    kind: 'signin',
    actor: () => ['Verified with a factor'],
    user: () => ['Verified with a factor'],
  },
  'group.profile.update': {
    kind: 'settings',
    actor: (p) => ['Changed the profile of group ', p.group],
    group: () => ['Profile changed'],
  },
};

/** Kinds for event types no template states, by family prefix. */
const FAMILY_KINDS: ReadonlyArray<readonly [string, ActivityKind]> = [
  ['group.user_membership.', 'membership'],
  ['application.user_membership.', 'access'],
  ['group.application_assignment.', 'access'],
  ['application.policy.', 'settings'],
  ['application.', 'other'],
  ['user.lifecycle.', 'lifecycle'],
  ['group.lifecycle.', 'lifecycle'],
  ['user.account.', 'account'],
  ['user.mfa.', 'factors'],
  ['user.session.', 'signin'],
  ['user.authentication.', 'signin'],
  ['group.rule.', 'rules'],
  ['policy.', 'policies'],
];

/**
 * Classify an event by its type code.
 *
 * @param eventType - Okta's `eventType`, e.g. `group.user_membership.add`.
 */
export function activityKindOf(eventType: string): ActivityKind {
  const exact = EXACT[eventType];
  if (exact) return exact.kind;
  for (const [prefix, kind] of FAMILY_KINDS) if (eventType.startsWith(prefix)) return kind;
  return 'other';
}

/**
 * The event types a kind covers, as the System Log can be asked for them: the
 * type families (`sw`) and the single types (`eq`) that {@link activityKindOf}
 * classifies as `kind`. Derived from the same tables, so the two cannot drift.
 * Every event type of the kind matches one of them; a match that classifies
 * otherwise (none today) is dropped by the kind filter on what was read.
 *
 * `null` for `other`, which is "none of the above" and has no positive form the
 * System Log filter accepts.
 *
 * @param kind - The kind.
 */
export function kindEventTypes(
  kind: ActivityKind,
): { prefixes: readonly string[]; exact: readonly string[] } | null {
  if (kind === 'other') return null;
  const prefixes = FAMILY_KINDS.filter(([, of]) => of === kind).map(([prefix]) => prefix);
  const exact = Object.entries(EXACT)
    .filter(
      ([type, template]) => template.kind === kind && !prefixes.some((p) => type.startsWith(p)),
    )
    .map(([type]) => type);
  return { prefixes, exact };
}

/** A stated event, and whether a template stated it. */
export interface StatedEvent {
  sentence: Sentence;
  /**
   * `true` when no template knows this event type: the sentence is Okta's
   * `displayMessage` (or the type itself) and the row shows the type beneath it.
   */
  raw: boolean;
}

/** Upper-case a sentence's first letter when it opens with text. */
function capitalise(sentence: Sentence): Sentence {
  const [first, ...rest] = sentence;
  if (typeof first !== 'string' || first.length === 0) return sentence;
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest];
}

/**
 * State one event from a point of view.
 *
 * @param event - A validated System Log event.
 * @param viewpoint - Whose page the sentence is written for.
 */
export function stateEvent(event: SystemLogEvent, viewpoint: ActivityViewpoint): StatedEvent {
  const template = EXACT[event.eventType];
  if (!template) {
    return { sentence: [event.displayMessage || event.eventType], raw: true };
  }
  const parts: Parts = {
    user: ref(event, 'user'),
    group: ref(event, 'group'),
    app: ref(event, 'app'),
  };
  const write = (viewpoint !== 'actor' && template[viewpoint]) || template.actor;
  const sentence = capitalise(write(parts));
  // A profile change names the attributes Okta listed — names only; Okta never
  // logs the old or new values, and the row says so.
  const attributes =
    event.eventType === 'user.account.update_profile' ? changedAttributes(event) : [];
  return {
    sentence: attributes.length > 0 ? [...sentence, `: ${attributes.join(', ')}`] : sentence,
    raw: false,
  };
}

/**
 * A sentence as plain text, for accessible names and tests, never for a
 * decision.
 *
 * @param sentence - The sentence.
 */
export function sentenceText(sentence: Sentence): string {
  return sentence.map((part) => (typeof part === 'string' ? part : part.name)).join('');
}
