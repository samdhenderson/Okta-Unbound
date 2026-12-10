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

/** The entities a template may name, and the role an admin-role event granted. */
interface Parts {
  user: EntityRef;
  group: EntityRef;
  app: EntityRef;
  /** The role in a privilege event: Okta's `privilegeGranted`, or "an admin role". */
  role: string;
}

/** One sentence writer per point of view. `actor` is the fallback. */
interface Variants {
  actor: (p: Parts) => Sentence;
  user?: (p: Parts) => Sentence;
  group?: (p: Parts) => Sentence;
  app?: (p: Parts) => Sentence;
}

/**
 * One event type's kind and sentences. `attempt` is what the row says when the event was
 * refused ("Adding Priya to Finance – AP"). `countLanded` and `countRefused` state a fold of
 * `n` events; `null` leaves the fold to {@link countSentence}'s fallback.
 */
interface Template extends Variants {
  kind: ActivityKind;
  attempt: Variants;
  countLanded?: (
    n: number,
    p: Parts,
    viewpoint: ActivityViewpoint,
    distinct: DistinctTargets,
  ) => Sentence | null;
  countRefused?: (
    n: number,
    p: Parts,
    viewpoint: ActivityViewpoint,
    distinct: DistinctTargets,
  ) => Sentence | null;
}

/** How many different people, groups and apps a fold's events name as targets. */
export interface DistinctTargets {
  people: number;
  groups: number;
  apps: number;
}

/** A lifecycle verb for one subject type: "Activated" / "Activated Priya". */
function lifecycle(verb: string, ing: string, of: 'user' | 'group' | 'app'): Template {
  return {
    kind: 'lifecycle',
    actor: (p) => [`${verb} `, p[of]],
    [of]: () => [verb],
    attempt: { actor: (p) => [`${ing} `, p[of]], [of]: () => [ing] },
  };
}

/** An event that names no entity, in one sentence from every point of view. */
function fixed(kind: ActivityKind, said: string, attempt: string): Template {
  return { kind, actor: () => [said], attempt: { actor: () => [attempt] } };
}

/** `1 person` / `14 people`, `1 group` / `3 groups`. */
function counted(n: number, one: string, many: string): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

/** The counts of group membership adds (`add`) or removes, per point of view. */
function membershipCounts(add: boolean): Pick<Template, 'countLanded' | 'countRefused'> {
  const people = (n: number) => counted(n, 'person', 'people');
  const groups = (n: number) => counted(n, 'group', 'groups');
  return {
    // A noun counts entities: the same one hit twice is a repeat, which the fallback states.
    countLanded: (n, p, viewpoint, d) => {
      if (viewpoint === 'group' && n === d.people) {
        return [`${people(n)} ${add ? 'added' : 'removed'}`];
      }
      if (viewpoint === 'user' && n === d.groups) {
        return [`${add ? 'Added to' : 'Removed from'} ${groups(n)}`];
      }
      if (viewpoint === 'actor' && n === d.people) {
        return [`${add ? 'Added' : 'Removed'} ${people(n)} ${add ? 'to' : 'from'} `, p.group];
      }
      return null;
    },
    countRefused: (n, p, viewpoint, d) => {
      if (viewpoint === 'group' && n === d.people) {
        return [`${add ? 'Adding' : 'Removing'} ${people(n)} refused`];
      }
      if (viewpoint === 'user' && n === d.groups) {
        return [`${add ? 'Adding to' : 'Removing from'} ${groups(n)} refused`];
      }
      if (viewpoint === 'actor' && n === d.people) {
        return [
          `${add ? 'Adding' : 'Removing'} ${people(n)} ${add ? 'to' : 'from'} `,
          p.group,
          ' refused',
        ];
      }
      return null;
    },
  };
}

/** The counts of app assignments (`add`) or removals, per point of view. */
function assignmentCounts(add: boolean): Pick<Template, 'countLanded' | 'countRefused'> {
  const people = (n: number) => counted(n, 'person', 'people');
  const apps = (n: number) => counted(n, 'app', 'apps');
  return {
    countLanded: (n, p, viewpoint, d) => {
      if (viewpoint === 'app' && n === d.people) {
        return [add ? `Assigned to ${people(n)}` : `Unassigned ${people(n)}`];
      }
      if (viewpoint === 'user' && n === d.apps) {
        return [add ? `Assigned ${apps(n)}` : `Unassigned from ${apps(n)}`];
      }
      if (viewpoint === 'actor' && n === d.people) {
        return [add ? 'Assigned ' : 'Unassigned ', p.app, ` ${add ? 'to' : 'from'} ${people(n)}`];
      }
      return null;
    },
    countRefused: (n, p, viewpoint, d) => {
      if (viewpoint === 'app' && n === d.people) {
        return [add ? `Assigning to ${people(n)} refused` : `Unassigning ${people(n)} refused`];
      }
      if (viewpoint === 'user' && n === d.apps) {
        return [add ? `Assigning ${apps(n)} refused` : `Unassigning from ${apps(n)} refused`];
      }
      if (viewpoint === 'actor' && n === d.people) {
        return [
          add ? 'Assigning ' : 'Unassigning ',
          p.app,
          ` ${add ? 'to' : 'from'} ${people(n)} refused`,
        ];
      }
      return null;
    },
  };
}

/** Templates by exact event type. */
const EXACT: Record<string, Template> = {
  'group.user_membership.add': {
    kind: 'membership',
    actor: (p) => ['Added ', p.user, ' to ', p.group],
    user: (p) => ['Added to ', p.group],
    group: (p) => [p.user, ' added'],
    attempt: {
      actor: (p) => ['Adding ', p.user, ' to ', p.group],
      user: (p) => ['Adding to ', p.group],
      group: (p) => ['Adding ', p.user],
    },
    ...membershipCounts(true),
  },
  'group.user_membership.remove': {
    kind: 'membership',
    actor: (p) => ['Removed ', p.user, ' from ', p.group],
    user: (p) => ['Removed from ', p.group],
    group: (p) => [p.user, ' removed'],
    attempt: {
      actor: (p) => ['Removing ', p.user, ' from ', p.group],
      user: (p) => ['Removing from ', p.group],
      group: (p) => ['Removing ', p.user],
    },
    ...membershipCounts(false),
  },
  'group.user_membership.rule.error': {
    kind: 'membership',
    actor: (p) => ['A rule of ', p.group, ' failed'],
    group: () => ['A rule failed'],
    user: () => ['A group rule failed'],
    attempt: { actor: (p) => ['Running a rule of ', p.group], group: () => ['Running a rule'] },
  },
  'group.user_membership.rule.invalidate': {
    kind: 'membership',
    actor: (p) => ['A rule of ', p.group, ' became invalid'],
    group: () => ['A rule became invalid'],
    attempt: {
      actor: (p) => ['Invalidating a rule of ', p.group],
      group: () => ['Invalidating a rule'],
    },
  },
  'group.user_membership.rule.evaluation': {
    kind: 'membership',
    actor: (p) => ['A group rule checked ', p.user],
    user: () => ['Checked by a group rule'],
    group: (p) => [p.user, ' checked by a rule'],
    attempt: {
      actor: (p) => ['Checking ', p.user, ' against a group rule'],
      user: () => ['Checking against a group rule'],
      group: (p) => ['Checking ', p.user, ' against a rule'],
    },
  },
  'group.user_membership.rule.trigger': {
    kind: 'membership',
    actor: (p) => ['A group rule triggered for ', p.user],
    user: () => ['A group rule triggered'],
    group: (p) => ['A rule triggered for ', p.user],
    attempt: {
      actor: (p) => ['Triggering a group rule for ', p.user],
      user: () => ['Triggering a group rule'],
      group: (p) => ['Triggering a rule for ', p.user],
    },
  },
  'application.user_membership.add': {
    kind: 'access',
    actor: (p) => ['Assigned ', p.app, ' to ', p.user],
    user: (p) => ['Assigned ', p.app],
    app: (p) => ['Assigned to ', p.user],
    attempt: {
      actor: (p) => ['Assigning ', p.app, ' to ', p.user],
      user: (p) => ['Assigning ', p.app],
      app: (p) => ['Assigning to ', p.user],
    },
    ...assignmentCounts(true),
  },
  'application.user_membership.remove': {
    kind: 'access',
    actor: (p) => ['Unassigned ', p.user, ' from ', p.app],
    user: (p) => ['Unassigned from ', p.app],
    app: (p) => ['Unassigned ', p.user],
    attempt: {
      actor: (p) => ['Unassigning ', p.user, ' from ', p.app],
      user: (p) => ['Unassigning from ', p.app],
      app: (p) => ['Unassigning ', p.user],
    },
    ...assignmentCounts(false),
  },
  'application.user_membership.update': {
    kind: 'access',
    actor: (p) => ['Changed the assignment of ', p.user, ' to ', p.app],
    user: (p) => ['Assignment to ', p.app, ' changed'],
    app: (p) => ['Assignment of ', p.user, ' changed'],
    attempt: {
      actor: (p) => ['Changing the assignment of ', p.user, ' to ', p.app],
      user: (p) => ['Changing the assignment to ', p.app],
      app: (p) => ['Changing the assignment of ', p.user],
    },
  },
  'application.user_membership.provision': {
    kind: 'access',
    actor: (p) => ['Provisioned ', p.user, ' to ', p.app],
    user: (p) => ['Provisioned to ', p.app],
    app: (p) => ['Provisioned ', p.user],
    attempt: {
      actor: (p) => ['Provisioning ', p.user, ' to ', p.app],
      user: (p) => ['Provisioning to ', p.app],
      app: (p) => ['Provisioning ', p.user],
    },
  },
  'application.user_membership.deprovision': {
    kind: 'access',
    actor: (p) => ['Deprovisioned ', p.user, ' from ', p.app],
    user: (p) => ['Deprovisioned from ', p.app],
    app: (p) => ['Deprovisioned ', p.user],
    attempt: {
      actor: (p) => ['Deprovisioning ', p.user, ' from ', p.app],
      user: (p) => ['Deprovisioning from ', p.app],
      app: (p) => ['Deprovisioning ', p.user],
    },
  },
  'group.application_assignment.add': {
    kind: 'access',
    actor: (p) => ['Assigned ', p.app, ' to group ', p.group],
    group: (p) => ['Assigned ', p.app],
    app: (p) => ['Assigned to group ', p.group],
    attempt: {
      actor: (p) => ['Assigning ', p.app, ' to group ', p.group],
      group: (p) => ['Assigning ', p.app],
      app: (p) => ['Assigning to group ', p.group],
    },
  },
  'group.application_assignment.remove': {
    kind: 'access',
    actor: (p) => ['Unassigned group ', p.group, ' from ', p.app],
    group: (p) => ['Unassigned from ', p.app],
    app: (p) => ['Unassigned group ', p.group],
    attempt: {
      actor: (p) => ['Unassigning group ', p.group, ' from ', p.app],
      group: (p) => ['Unassigning from ', p.app],
      app: (p) => ['Unassigning group ', p.group],
    },
  },
  'group.application_assignment.update': {
    kind: 'access',
    actor: (p) => ['Changed the assignment of group ', p.group, ' to ', p.app],
    group: (p) => ['Assignment to ', p.app, ' changed'],
    app: (p) => ['Assignment of group ', p.group, ' changed'],
    attempt: {
      actor: (p) => ['Changing the assignment of group ', p.group, ' to ', p.app],
      group: (p) => ['Changing the assignment to ', p.app],
      app: (p) => ['Changing the assignment of group ', p.group],
    },
  },
  'application.lifecycle.create': lifecycle('Created', 'Creating', 'app'),
  'application.lifecycle.activate': lifecycle('Activated', 'Activating', 'app'),
  'application.lifecycle.deactivate': lifecycle('Deactivated', 'Deactivating', 'app'),
  'application.lifecycle.delete': lifecycle('Deleted', 'Deleting', 'app'),
  'application.lifecycle.update': {
    kind: 'settings',
    actor: (p) => ['Changed the settings of ', p.app],
    app: () => ['Settings changed'],
    attempt: {
      actor: (p) => ['Changing the settings of ', p.app],
      app: () => ['Changing the settings'],
    },
  },
  'application.policy.sign_on.deny_access': {
    kind: 'settings',
    actor: (p) => ['Refused ', p.user, ' access to ', p.app],
    user: (p) => ['Refused access to ', p.app],
    app: (p) => ['Refused access for ', p.user],
    attempt: {
      actor: (p) => ['Opening ', p.app, ' as ', p.user],
      user: (p) => ['Opening ', p.app],
      app: (p) => ['Opening by ', p.user],
    },
  },
  'application.provision.user.push': {
    kind: 'other',
    actor: (p) => ['Pushed ', p.user, ' to ', p.app],
    user: (p) => ['Pushed to ', p.app],
    app: (p) => ['Pushed ', p.user],
    attempt: {
      actor: (p) => ['Pushing ', p.user, ' to ', p.app],
      user: (p) => ['Pushing to ', p.app],
      app: (p) => ['Pushing ', p.user],
    },
  },
  'application.provision.user.push_profile': {
    kind: 'other',
    actor: (p) => ['Pushed the profile of ', p.user, ' to ', p.app],
    user: (p) => ['Pushed the profile to ', p.app],
    app: (p) => ['Pushed the profile of ', p.user],
    attempt: {
      actor: (p) => ['Pushing the profile of ', p.user, ' to ', p.app],
      user: (p) => ['Pushing the profile to ', p.app],
      app: (p) => ['Pushing the profile of ', p.user],
    },
  },
  'application.provision.user.sync': {
    kind: 'other',
    actor: (p) => ['Synced ', p.user, ' with ', p.app],
    user: (p) => ['Synced with ', p.app],
    app: (p) => ['Synced ', p.user],
    attempt: {
      actor: (p) => ['Syncing ', p.user, ' with ', p.app],
      user: (p) => ['Syncing with ', p.app],
      app: (p) => ['Syncing ', p.user],
    },
  },
  'app.app_instance.provision_sync_job.failed': {
    kind: 'other',
    actor: (p) => ['A provisioning sync of ', p.app, ' failed'],
    app: () => ['A provisioning sync failed'],
    attempt: {
      actor: (p) => ['Running a provisioning sync of ', p.app],
      app: () => ['Running a provisioning sync'],
    },
  },
  'app.app_instance.provision_sync_job.started': {
    kind: 'other',
    actor: (p) => ['Started a provisioning sync of ', p.app],
    app: () => ['Started a provisioning sync'],
    attempt: {
      actor: (p) => ['Starting a provisioning sync of ', p.app],
      app: () => ['Starting a provisioning sync'],
    },
  },
  'app.app_instance.provision_sync_job.completed': {
    kind: 'other',
    actor: (p) => ['Finished a provisioning sync of ', p.app],
    app: () => ['Finished a provisioning sync'],
    attempt: {
      actor: (p) => ['Finishing a provisioning sync of ', p.app],
      app: () => ['Finishing a provisioning sync'],
    },
  },
  'app.oauth2.client.read_client_secret': {
    kind: 'other',
    actor: (p) => ['Read the client secret of ', p.app],
    app: () => ['Client secret read'],
    attempt: {
      actor: (p) => ['Reading the client secret of ', p.app],
      app: () => ['Reading the client secret'],
    },
  },
  'app.oauth2.as.token.grant': fixed('other', 'Issued a token', 'Issuing a token'),
  'user.lifecycle.create': lifecycle('Created', 'Creating', 'user'),
  'user.lifecycle.activate': lifecycle('Activated', 'Activating', 'user'),
  'user.lifecycle.reactivate': lifecycle('Reactivated', 'Reactivating', 'user'),
  'user.lifecycle.deactivate': lifecycle('Deactivated', 'Deactivating', 'user'),
  'user.lifecycle.suspend': lifecycle('Suspended', 'Suspending', 'user'),
  'user.lifecycle.unsuspend': lifecycle('Unsuspended', 'Unsuspending', 'user'),
  'user.lifecycle.delete.initiated': lifecycle('Deleted', 'Deleting', 'user'),
  'user.lifecycle.password_mass_expiry': fixed(
    'lifecycle',
    'Expired passwords in bulk',
    'Expiring passwords in bulk',
  ),
  'group.lifecycle.create': lifecycle('Created', 'Creating', 'group'),
  'group.lifecycle.delete': lifecycle('Deleted', 'Deleting', 'group'),
  'group.profile.update': {
    kind: 'settings',
    actor: (p) => ['Changed the profile of group ', p.group],
    group: () => ['Profile changed'],
    attempt: {
      actor: (p) => ['Changing the profile of group ', p.group],
      group: () => ['Changing the profile'],
    },
  },
  'group.privilege.grant': {
    kind: 'other',
    actor: (p) => ['Granted ', p.role, ' to group ', p.group],
    group: (p) => ['Granted ', p.role],
    attempt: {
      actor: (p) => ['Granting ', p.role, ' to group ', p.group],
      group: (p) => ['Granting ', p.role],
    },
  },
  'group.privilege.revoke': {
    kind: 'other',
    actor: (p) => ['Revoked ', p.role, ' from group ', p.group],
    group: (p) => ['Revoked ', p.role],
    attempt: {
      actor: (p) => ['Revoking ', p.role, ' from group ', p.group],
      group: (p) => ['Revoking ', p.role],
    },
  },
  'user.account.update_profile': {
    kind: 'account',
    actor: (p) => ['Updated the profile of ', p.user],
    user: () => ['Profile updated'],
    attempt: {
      actor: (p) => ['Updating the profile of ', p.user],
      user: () => ['Updating the profile'],
    },
  },
  'user.account.reset_password': {
    kind: 'account',
    actor: (p) => ['Reset the password of ', p.user],
    user: () => ['Password reset'],
    attempt: {
      actor: (p) => ['Resetting the password of ', p.user],
      user: () => ['Resetting the password'],
    },
  },
  'user.account.update_password': {
    kind: 'account',
    actor: (p) => ['Changed the password of ', p.user],
    user: () => ['Password changed'],
    attempt: {
      actor: (p) => ['Changing the password of ', p.user],
      user: () => ['Changing the password'],
    },
  },
  'user.account.expire_password': {
    kind: 'account',
    actor: (p) => ['Expired the password of ', p.user],
    user: () => ['Password expired'],
    attempt: {
      actor: (p) => ['Expiring the password of ', p.user],
      user: () => ['Expiring the password'],
    },
  },
  'user.account.lock': {
    kind: 'account',
    actor: () => ['Account locked'],
    user: () => ['Account locked'],
    attempt: { actor: () => ['Locking the account'] },
  },
  'user.account.lock.limit': {
    kind: 'account',
    actor: (p) => [p.user, ' hit the lockout limit'],
    user: () => ['Hit the lockout limit'],
    attempt: {
      actor: (p) => [p.user, ' reaching the lockout limit'],
      user: () => ['Reaching the lockout limit'],
    },
  },
  'user.account.unlock': {
    kind: 'account',
    actor: (p) => ['Unlocked ', p.user],
    user: () => ['Account unlocked'],
    attempt: {
      actor: (p) => ['Unlocking ', p.user],
      user: () => ['Unlocking the account'],
    },
  },
  'user.account.unlock_by_admin': {
    kind: 'account',
    actor: (p) => ['Unlocked ', p.user],
    user: () => ['Account unlocked'],
    attempt: {
      actor: (p) => ['Unlocking ', p.user],
      user: () => ['Unlocking the account'],
    },
  },
  'user.account.privilege.grant': {
    kind: 'account',
    actor: (p) => ['Granted ', p.role, ' to ', p.user],
    user: (p) => ['Granted ', p.role],
    attempt: {
      actor: (p) => ['Granting ', p.role, ' to ', p.user],
      user: (p) => ['Granting ', p.role],
    },
  },
  'user.account.privilege.revoke': {
    kind: 'account',
    actor: (p) => ['Revoked ', p.role, ' from ', p.user],
    user: (p) => ['Revoked ', p.role],
    attempt: {
      actor: (p) => ['Revoking ', p.role, ' from ', p.user],
      user: (p) => ['Revoking ', p.role],
    },
  },
  'user.account.report_suspicious_activity_by_enduser': {
    kind: 'account',
    actor: (p) => [p.user, ' reported suspicious activity'],
    user: () => ['Reported suspicious activity'],
    attempt: {
      actor: (p) => [p.user, ' reporting suspicious activity'],
      user: () => ['Reporting suspicious activity'],
    },
  },
  'user.mfa.factor.activate': {
    kind: 'factors',
    actor: () => ['Enrolled a factor'],
    user: () => ['Enrolled a factor'],
    attempt: { actor: () => ['Enrolling a factor'] },
  },
  'user.mfa.factor.deactivate': {
    kind: 'factors',
    actor: (p) => ['Removed a factor from ', p.user],
    user: () => ['Factor removed'],
    attempt: {
      actor: (p) => ['Removing a factor from ', p.user],
      user: () => ['Removing a factor'],
    },
  },
  'user.mfa.factor.reset_all': {
    kind: 'factors',
    actor: (p) => ['Reset every factor of ', p.user],
    user: () => ['Every factor reset'],
    attempt: {
      actor: (p) => ['Resetting every factor of ', p.user],
      user: () => ['Resetting every factor'],
    },
  },
  'user.mfa.attempt_bypass': {
    kind: 'factors',
    actor: (p) => ['Attempted to bypass MFA for ', p.user],
    user: () => ['Attempted to bypass MFA'],
    attempt: {
      actor: (p) => ['Attempting to bypass MFA for ', p.user],
      user: () => ['Attempting to bypass MFA'],
    },
  },
  'user.mfa.okta_verify.deny_push': {
    kind: 'factors',
    actor: (p) => [p.user, ' denied a push'],
    user: () => ['Denied a push'],
    attempt: { actor: (p) => [p.user, ' denying a push'], user: () => ['Denying a push'] },
  },
  'user.session.start': {
    kind: 'signin',
    actor: () => ['Signed in to Okta'],
    user: () => ['Signed in to Okta'],
    attempt: { actor: () => ['Signing in'] },
  },
  'user.session.end': {
    kind: 'signin',
    actor: () => ['Signed out of Okta'],
    user: () => ['Signed out of Okta'],
    attempt: { actor: () => ['Signing out'] },
  },
  'user.authentication.sso': {
    kind: 'signin',
    actor: (p) => ['Opened ', p.app],
    user: (p) => ['Opened ', p.app],
    app: (p) => ['Opened by ', p.user],
    attempt: {
      actor: (p) => ['Opening ', p.app],
      app: (p) => ['Opening by ', p.user],
    },
  },
  'user.authentication.auth_via_mfa': {
    kind: 'signin',
    actor: () => ['Verified with a factor'],
    user: () => ['Verified with a factor'],
    attempt: { actor: () => ['Verifying with a factor'] },
  },
  'user.authentication.verify': {
    kind: 'signin',
    actor: () => ['Verified identity'],
    attempt: { actor: () => ['Verifying identity'] },
  },
  'policy.lifecycle.create': fixed('policies', 'Created a policy', 'Creating a policy'),
  'policy.lifecycle.update': fixed('policies', 'Changed a policy', 'Changing a policy'),
  'policy.lifecycle.delete': fixed('policies', 'Deleted a policy', 'Deleting a policy'),
  'policy.lifecycle.activate': fixed('policies', 'Activated a policy', 'Activating a policy'),
  'policy.lifecycle.deactivate': fixed('policies', 'Deactivated a policy', 'Deactivating a policy'),
  'policy.rule.add': fixed('policies', 'Added a policy rule', 'Adding a policy rule'),
  'policy.rule.update': fixed('policies', 'Changed a policy rule', 'Changing a policy rule'),
  'policy.rule.delete': fixed('policies', 'Deleted a policy rule', 'Deleting a policy rule'),
  'policy.rule.activate': fixed('policies', 'Activated a policy rule', 'Activating a policy rule'),
  'policy.rule.deactivate': fixed(
    'policies',
    'Deactivated a policy rule',
    'Deactivating a policy rule',
  ),
  'policy.evaluate_sign_on': {
    kind: 'policies',
    actor: (p) => ['Evaluated the sign-on policy for ', p.user],
    user: () => ['Sign-on policy evaluated'],
    attempt: {
      actor: (p) => ['Evaluating the sign-on policy for ', p.user],
      user: () => ['Evaluating the sign-on policy'],
    },
  },
  'iam.role.create': fixed('other', 'Created a custom admin role', 'Creating a custom admin role'),
  'iam.role.update': fixed('other', 'Changed a custom admin role', 'Changing a custom admin role'),
  'iam.role.delete': fixed('other', 'Deleted a custom admin role', 'Deleting a custom admin role'),
  'iam.role.permissions.add': fixed(
    'other',
    'Added permissions to a custom admin role',
    'Adding permissions to a custom admin role',
  ),
  'iam.role.permissions.delete': fixed(
    'other',
    'Removed permissions from a custom admin role',
    'Removing permissions from a custom admin role',
  ),
  'zone.update': fixed('other', 'Changed a network zone', 'Changing a network zone'),
  'zone.make_blacklist': fixed(
    'other',
    'Made a network zone a blocklist',
    'Making a network zone a blocklist',
  ),
  'system.api_token.create': fixed('other', 'Created an API token', 'Creating an API token'),
  'system.api_token.request_outside_allowed_range': fixed(
    'other',
    'An API token was used from outside its allowed range',
    'Using an API token from outside its allowed range',
  ),
  'system.push.send_factor_verify_push': {
    kind: 'other',
    actor: (p) => ['Sent a verification push to ', p.user],
    user: () => ['Verification push sent'],
    attempt: {
      actor: (p) => ['Sending a verification push to ', p.user],
      user: () => ['Sending a verification push'],
    },
  },
  'system.email.send_factor_verify_message': {
    kind: 'other',
    actor: (p) => ['Sent a verification email to ', p.user],
    user: () => ['Verification email sent'],
    attempt: {
      actor: (p) => ['Sending a verification email to ', p.user],
      user: () => ['Sending a verification email'],
    },
  },
  'system.import.start': fixed('other', 'Started an import', 'Starting an import'),
  'system.import.complete': fixed('other', 'Finished an import', 'Finishing an import'),
  'security.threat.detected': fixed('other', 'Threat detected', 'Detecting a threat'),
  'security.attack.start': fixed('other', 'Attack detected', 'Detecting an attack'),
  'security.request.blocked': fixed('other', 'Request blocked', 'Blocking a request'),
  'security.breached_credential.detected': {
    kind: 'other',
    actor: (p) => ['Found the password of ', p.user, ' in a breach'],
    user: () => ['Password found in a breach'],
    attempt: {
      actor: (p) => ['Checking the password of ', p.user, ' against breaches'],
      user: () => ['Checking the password against breaches'],
    },
  },
};

/** Every event type a template states. */
export const TEMPLATED_EVENT_TYPES: readonly string[] = Object.keys(EXACT);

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
   * What the row says when Okta refused the event ("Adding Priya to Finance – AP"); `null`
   * absent when no template knows the type (so the raw result stays `{ sentence, raw }`).
   */
  attempt?: Sentence;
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

/** The role a privilege event granted or revoked, from Okta's typed `privilegeGranted` field. */
function roleOf(event: SystemLogEvent): string {
  return event.debugContext?.debugData?.privilegeGranted?.trim() || 'an admin role';
}

/** The entities and role an event names. */
function partsOf(event: SystemLogEvent): Parts {
  return {
    user: ref(event, 'user'),
    group: ref(event, 'group'),
    app: ref(event, 'app'),
    role: roleOf(event),
  };
}

/** The writer for a point of view, or the actor's. */
function writerFor(variants: Variants, viewpoint: ActivityViewpoint): (p: Parts) => Sentence {
  return (viewpoint !== 'actor' && variants[viewpoint]) || variants.actor;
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
  const parts = partsOf(event);
  const sentence = capitalise(writerFor(template, viewpoint)(parts));
  const attempt = capitalise(writerFor(template.attempt, viewpoint)(parts));
  // A profile change names the attributes Okta listed — names only; Okta never
  // logs the old or new values, and the row says so.
  const attributes =
    event.eventType === 'user.account.update_profile' ? changedAttributes(event) : [];
  return {
    sentence: attributes.length > 0 ? [...sentence, `: ${attributes.join(', ')}`] : sentence,
    attempt,
    raw: false,
  };
}

/** What {@link countSentence} reads from the first event of a fold. */
export interface CountSample {
  eventType: string;
  sentence: Sentence;
  attempt?: Sentence | null;
  /** The validated event, for the entities the count names. */
  event: SystemLogEvent;
}

/**
 * State a fold of `n` events of one type and outcome. The events must name the same group,
 * app or person as the sample for a sentence that names it, as a fold's caller guarantees.
 *
 * @param sample - The fold's first event.
 * @param n - How many events the fold holds.
 * @param outcome - `refused` for events Okta refused, `landed` for the rest.
 * @param viewpoint - Whose page the sentence is written for.
 * @param distinct - How many different entities the events name; a noun count states them only
 *   when each event named a different one. Omitted, every event is taken to name its own.
 */
export function countSentence(
  sample: CountSample,
  n: number,
  outcome: 'refused' | 'landed',
  viewpoint: ActivityViewpoint,
  distinct: DistinctTargets = { people: n, groups: n, apps: n },
): Sentence {
  const template = EXACT[sample.eventType];
  const count = outcome === 'landed' ? template?.countLanded : template?.countRefused;
  const stated = count?.(n, partsOf(sample.event), viewpoint, distinct);
  if (stated) return capitalise(stated);
  // More events than entities, or no count template: the events are counted, not the entities.
  const times = n > 1 ? [` ${n.toLocaleString()} times`] : [];
  if (outcome === 'landed') return [...sample.sentence, ...times];
  return [...(sample.attempt ?? sample.sentence), ' refused', ...times];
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
