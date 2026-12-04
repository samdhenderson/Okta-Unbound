/**
 * @module sidepanel/components/home/spine/taskRegistry
 * @description What Home lists, by kind: every task row's words, its order, and
 * what one press does. Pure — no React, no I/O — so the list is tested whole and
 * the components only render it.
 *
 * **A task is not a feature.** A task is something an admin wants done; a
 * feature is something the app can do, recorded with its status in
 * `docs/features.md`. A task row names the outcome and leads to the feature
 * that does it, the most direct one where several could. This module is "Home's
 * feature list" (`docs/home-feature-list.md`): the task rows that point at
 * features.
 *
 * **A row ships only if one press does something true today.** Each row's press
 * is a {@link TaskAction}: a `NavigationIntent` the shell already handles, or
 * a chooser — one pick, or two in place for a task between two entities — and
 * then a `NavigationIntent` for what was chosen. A row whose destination needs an entry point the panel does not have
 * (Export, History, the Rules list's duplicates view) is not here at all. A row
 * lands on the feature itself — a page's verb already under way, both entities
 * of a two-entity task already chosen — and stops short only at the feature's
 * own confirm (`docs/home-feature-list.md`, "All the way to the feature").
 *
 * **The subject.** With a user or group in use as Home's subject
 * ({@link SubjectRef}), every row of the subject's own kind takes its name; on
 * the other kinds only the rows that involve that kind take it, and the caller
 * lists them first under "With <name>" ({@link TaskListView.cross}).
 *
 * **Costs are worked out, never written down.** A row that walks a group's
 * roster states what the walk reads — the roster alone, since the page's other
 * arrival reads depend on the cache — from the member count read when the group
 * was pulled in and the page size the walk uses; with no count it says how the
 * page decides instead.
 *
 * Availability is a property of the action ({@link isAvailable}): a row whose
 * destination this build cannot open is omitted rather than shown disabled.
 */
import type {
  EntityType,
  NavigationIntent,
  RuleDestination,
} from '../../../contexts/NavigationContext';
import {
  encodeLastLoginFilter,
  LAST_LOGIN_DIMENSION,
  lastLoginFilterLabel,
  type LastLoginFilter,
} from '../../members/lastLoginFilter';
import { AUTO_LOAD_MEMBER_CAP } from '../../groups/detail/memberLoadBudget';
import { SYSTEM_LOG_RETENTION_DAYS } from '../../../../shared/utils/systemLog';
import { OKTA_PAGE_SIZE } from '../../../../shared/utils/oktaPagination';
import { pluralize } from '../../../../shared/utils/plural';
import { ASSIGNMENT_SCAN_PACE_PER_MINUTE } from '../../../../shared/appProfiles/assignmentScan';

/** The five kinds down the spine, as routing codes; the labels are copy. */
export type TaskKind = 'users' | 'groups' | 'apps' | 'rules' | 'policies';

/** The kinds in the order the spine lists them. */
export const TASK_KINDS: readonly TaskKind[] = ['users', 'groups', 'apps', 'rules', 'policies'];

/** Each kind's label on the spine and in a "With …" list's second heading. */
export const TASK_KIND_LABEL: Readonly<Record<TaskKind, string>> = {
  users: 'Users',
  groups: 'Groups',
  apps: 'Apps',
  rules: 'Rules',
  policies: 'Policies',
};

/** An entity a chooser can pick: the five kinds the panel opens. */
export type ChooserKind = 'user' | 'group' | 'app' | 'rule' | 'policy';

/** A subject kind: the two kinds Home can hold as its subject. */
export type SubjectKind = 'user' | 'group';

/** The kind of row list a subject belongs to. */
export const SUBJECT_TASK_KIND: Readonly<Record<SubjectKind, TaskKind>> = {
  user: 'users',
  group: 'groups',
};

/** The entity Home holds as its subject, by name. */
export interface SubjectRef {
  /** User or group. */
  kind: SubjectKind;
  /** Its Okta id. */
  id: string;
  /** What to call it, as the page reported it. */
  name: string;
}

/** What a chooser hands back. */
export interface Picked {
  /** The kind the chooser searched. */
  kind: ChooserKind;
  /** The Okta id chosen. */
  id: string;
  /** Its name, as the search returned it. */
  name: string;
}

/** Facts in memory that change a row's words; none of them is read here. */
export interface TaskFacts {
  /**
   * The subject group's member count, read when it was pulled in; `null` until
   * that read answers, when it failed, or for a user subject.
   */
  memberCount: number | null;
  /** The subject group's Okta type, read with the count; `null` when not read. */
  groupType: string | null;
}

/**
 * The second of two picks: once the first entity is chosen, the chooser asks for
 * this one in place, and the press lands on the feature with both. The first
 * entity is never offered again when the two picks are of one kind.
 */
export interface SecondPick {
  /** The kind the second chooser searches. */
  chooser: ChooserKind;
  /** The second chooser's heading, naming what was chosen first. */
  title: (first: Picked) => string;
  /** Where the press lands, given both picks. */
  to: (first: Picked, second: Picked) => NavigationIntent;
}

/** The chooser half of a row's press: one pick, or two. */
interface ChooseBase {
  kind: 'choose';
  /** The kind the (first) chooser searches. */
  chooser: ChooserKind;
  /** The destination's kind, for availability. */
  opens: EntityType | 'rule-draft';
  /** What the destination will read, where it walks something. */
  note?: string;
}

/** What one press on a row does. */
export type TaskAction =
  /** Open a page, at a pane or a check where the intent names one. */
  | { kind: 'navigate'; intent: NavigationIntent }
  /** Open a one-kind chooser in place, then navigate for the entity chosen. */
  | (ChooseBase & { to: (picked: Picked) => NavigationIntent; then?: undefined })
  /** Open a chooser in place, then a second for the other entity, then navigate for both. */
  | (ChooseBase & { then: SecondPick; to?: undefined });

/** One row as the list shows it. */
export interface TaskRowView {
  /** Stable within a kind; also the row's DOM key. */
  id: string;
  /** The verb-led label. */
  label: string;
  /** The second line: what the press finds, or what is left to do. */
  detail: string;
  /** What a press does. */
  action: TaskAction;
  /** Whether the row carries the subject's name — its own kind's rows, and the "With" rows. */
  named: boolean;
}

/** A kind's rows with a subject in use: the rows that take its name, then the rest. */
export interface TaskListView {
  /** On another kind than the subject's: the rows that involve the subject, listed first. */
  cross: TaskRowView[];
  /** The kind's rows. */
  rows: TaskRowView[];
}

/** What this build can do, asked rather than assumed. */
export interface TaskCapabilities {
  /** Whether a page of this kind can be opened. */
  canNavigateTo: (type: EntityType) => boolean;
  /** Whether the rule builder can be opened on a seeded new rule. */
  canDraftRule: () => boolean;
  /** Whether the Users tab can be opened at an org-wide report. */
  canOpenUsersReport: () => boolean;
}

/** A row's words and press, before it is given its id. */
type Variant = Omit<TaskRowView, 'id' | 'named'>;

/** One task: its rows with no subject, with a user, and with a group. */
interface TaskDef {
  id: string;
  /** The row with no subject in use. */
  base: (facts: TaskFacts) => Variant;
  /** The row with a user in use, where it involves one. */
  user?: (subject: SubjectRef, facts: TaskFacts) => Variant;
  /** The row with a group in use, where it involves one. */
  group?: (subject: SubjectRef, facts: TaskFacts) => Variant;
}

/** `Ada Lovelace’s` — the possessive every subject label uses. */
const poss = (name: string): string => `${name}’s`;

const go = (intent: NavigationIntent): TaskAction => ({ kind: 'navigate', intent });

/** What "dormant" means on Home: not signed in within six months, as the Members filter says it. */
const DORMANT: LastLoginFilter = { mode: 'notWithin', window: '6m' };

/** The Members pane, narrowed to the dormant filter. */
const dormantIntent = (groupId: string): NavigationIntent => ({
  type: 'group',
  id: groupId,
  pane: 'members',
  memberFilter: {
    dimension: LAST_LOGIN_DIMENSION,
    value: encodeLastLoginFilter(DORMANT),
    label: lastLoginFilterLabel(DORMANT),
  },
});

const MEMBER = { one: 'member', other: 'members' };

const REQUEST = { one: 'request', other: 'requests' };

/**
 * What walking a roster of `count` members spends. Scoped to the roster: the
 * group's page also reads its rules, references and access grants on arrival,
 * whose cost depends on what is cached, so the sentence claims only the walk.
 */
function rosterSpend(count: number): string {
  // An empty group is still one request: the first page arrives, empty.
  const requests = pluralize(Math.max(1, Math.ceil(count / OKTA_PAGE_SIZE)), REQUEST);
  if (count === 0) return `Reading its empty roster takes ${requests}.`;
  return `Reading its roster of ${pluralize(count, MEMBER)} takes ${requests}.`;
}

/** The page's walk rate, for a chooser opening a roster whose size is not known yet. */
const PER_PAGE = `1 request per ${pluralize(OKTA_PAGE_SIZE, MEMBER)}`;

/** The roster a group's plain page loads on open, stated for its chooser. */
const MEMBERS_NOTE = `Members loads a roster of up to ${pluralize(AUTO_LOAD_MEMBER_CAP, MEMBER)} on open, ${PER_PAGE}; a larger one waits for Load members.`;

/** The roster the dormant filter walks, stated for its chooser. */
const DORMANT_NOTE = `Reads the whole roster, ${PER_PAGE}.`;

/**
 * The Members row's second line for a group in use: what opening its page reads,
 * which turns on whether the roster fits the page's auto-load budget.
 */
function membersDetail(facts: TaskFacts): string {
  const count = facts.memberCount;
  // No count read: say how the page decides, as the dormant row does.
  if (count === null) return MEMBERS_NOTE;
  if (count > AUTO_LOAD_MEMBER_CAP) return `${pluralize(count, MEMBER)}: waits for Load members.`;
  return rosterSpend(count);
}

/** MFA coverage on a group's Insights, open, at the scan's own confirm. */
const mfaIntent = (groupId: string): NavigationIntent => ({
  type: 'group',
  id: groupId,
  pane: 'insights',
  section: 'mfa-coverage',
});

/** What the MFA row reads before a group is chosen. */
const MFA_NOTE = `Opening a group loads a roster of up to ${pluralize(AUTO_LOAD_MEMBER_CAP, MEMBER)}, ${PER_PAGE}; a larger one waits for Load members. The scan runs only after its confirm, 1 request per member.`;

/** The MFA row's second line for a group in use, from its member count. */
function mfaDetail(facts: TaskFacts): string {
  const count = facts.memberCount;
  if (count === null) return 'No-MFA members. The scan waits for its confirm.';
  if (count === 0) return 'Its roster is empty: there is no one to scan.';
  if (count > AUTO_LOAD_MEMBER_CAP)
    return `${pluralize(count, MEMBER)}: waits for Load members, then the scan.`;
  return `The scan’s confirm comes first: ${pluralize(count, REQUEST)}, one per member.`;
}

/** A seeded new rule for one group: the builder writes nothing until Create. */
const draftFor = (groupId: string): NavigationIntent => ({ type: 'rule', draft: { groupId } });

/**
 * A user page with the check against one group already open. The group's type
 * rides along when Home has read it; otherwise the user page reads it first.
 */
const groupCheck = (
  userId: string,
  group: Pick<Picked, 'id' | 'name'>,
  groupType: string | null = null,
): NavigationIntent => ({
  type: 'user',
  id: userId,
  check: {
    kind: 'group',
    id: group.id,
    name: group.name,
    ...(groupType === null ? {} : { groupType }),
  },
});

/** A user page with the check against one rule already open. */
const ruleCheck = (userId: string, ruleId: string): NavigationIntent => ({
  type: 'user',
  id: userId,
  check: { kind: 'rule', id: ruleId },
});

/** The group subject's row for checking a chosen user's membership in it. */
const checkMembership = (subject: SubjectRef, facts: TaskFacts): Variant => ({
  label: `Check a user’s membership in ${subject.name}`,
  detail: 'You pick the user.',
  action: {
    kind: 'choose',
    chooser: 'user',
    opens: 'user',
    to: (picked) => groupCheck(picked.id, subject, facts.groupType),
  },
});

/** The user subject's row for checking their membership in a chosen group. */
const checkOwnMembership = (subject: SubjectRef): TaskAction => ({
  kind: 'choose',
  chooser: 'group',
  opens: 'user',
  to: (picked) => groupCheck(subject.id, picked),
});

/** A user page with the check against a chosen rule already open. */
const checkAgainstRule = (subject: SubjectRef): TaskAction => ({
  kind: 'choose',
  chooser: 'rule',
  opens: 'user',
  to: (picked) => ruleCheck(subject.id, picked.id),
});

/** A rule page with one of its own verbs already under way. */
const ruleVerb = (
  ruleId: string,
  open: NonNullable<RuleDestination['open']>,
): NavigationIntent => ({ type: 'rule', id: ruleId, open });

/** What the Profiles scan reads, stated for its chooser before the app's size is known. */
const SCAN_NOTE = `The scan reads the app’s assignments at ${ASSIGNMENT_SCAN_PACE_PER_MINUTE} pages a minute, then the members of each assigned group. Nothing is written to Okta.`;

/** What Preview impact reads, stated for its chooser. */
const IMPACT_NOTE = `Preview impact reads each target group’s roster, ${PER_PAGE}, and the org’s rules.`;

const BUILD: (detail: string) => TaskDef = (detail) => ({
  id: 'build',
  base: () => ({
    label: 'Build a group rule',
    detail,
    action: {
      kind: 'choose',
      chooser: 'group',
      opens: 'rule-draft',
      to: (picked) => draftFor(picked.id),
    },
  }),
  group: (s) => ({
    label: `Build a rule for ${s.name}`,
    detail: 'Preview who it adds first.',
    action: go(draftFor(s.id)),
  }),
});

/** Every kind's tasks, in the order the spine lists them. */
const TASKS: Readonly<Record<TaskKind, readonly TaskDef[]>> = {
  users: [
    {
      id: 'sources',
      base: () => ({
        label: 'View group membership sources',
        detail: 'Rule, direct add or app.',
        action: {
          kind: 'choose',
          chooser: 'user',
          opens: 'user',
          to: (p) => ({ type: 'user', id: p.id }),
        },
      }),
      user: (s) => ({
        label: `View ${poss(s.name)} membership sources`,
        detail: 'Rule, direct add or app.',
        action: go({ type: 'user', id: s.id }),
      }),
    },
    {
      id: 'membership',
      base: () => ({
        label: 'Check group membership',
        detail: 'Why in a group, or not. You pick both.',
        action: {
          kind: 'choose',
          chooser: 'user',
          opens: 'user',
          then: {
            chooser: 'group',
            title: (first) => `Check ${poss(first.name)} membership in a group`,
            to: (user, group) => groupCheck(user.id, group),
          },
        },
      }),
      user: (s) => ({
        label: `Check ${poss(s.name)} group membership`,
        detail: 'You pick the group.',
        action: checkOwnMembership(s),
      }),
      group: checkMembership,
    },
    {
      id: 'apps',
      base: () => ({
        label: 'View apps and their sources',
        detail: 'And the group behind each.',
        action: {
          kind: 'choose',
          chooser: 'user',
          opens: 'user',
          to: (p) => ({ type: 'user', id: p.id, pane: 'apps' }),
        },
      }),
      user: (s) => ({
        label: `View ${poss(s.name)} apps`,
        detail: 'And the group behind each.',
        action: go({ type: 'user', id: s.id, pane: 'apps' }),
      }),
    },
    {
      id: 'compare',
      base: () => ({
        label: 'Compare two users',
        detail: 'Groups and apps side by side. You pick both.',
        action: {
          kind: 'choose',
          chooser: 'user',
          opens: 'user',
          then: {
            chooser: 'user',
            title: (first) => `Compare ${first.name} with another user`,
            to: (first, second) => ({ type: 'user', id: first.id, compareWith: second.id }),
          },
        },
      }),
      user: (s) => ({
        label: `Compare ${s.name} with another user`,
        detail: 'You pick the user.',
        action: {
          kind: 'choose',
          chooser: 'user',
          opens: 'user',
          to: (p) => ({ type: 'user', id: s.id, compareWith: p.id }),
        },
      }),
    },
    {
      id: 'profile-change',
      base: () => ({
        label: 'Preview a profile change',
        detail: 'Groups gained or lost. The analysis runs at Save.',
        action: {
          kind: 'choose',
          chooser: 'user',
          opens: 'user',
          to: (p) => ({ type: 'user', id: p.id, pane: 'profile' }),
        },
      }),
      user: (s) => ({
        label: `Preview a profile change for ${s.name}`,
        detail: 'The analysis runs at Save.',
        action: go({ type: 'user', id: s.id, pane: 'profile' }),
      }),
    },
    {
      id: 'fields',
      base: () => ({
        label: 'View fields your rules read',
        detail: 'Fields your rules depend on.',
        action: {
          kind: 'choose',
          chooser: 'user',
          opens: 'user',
          to: (p) => ({ type: 'user', id: p.id, pane: 'profile' }),
        },
      }),
      user: (s) => ({
        label: 'View fields your rules read',
        detail: `On ${poss(s.name)} profile.`,
        action: go({ type: 'user', id: s.id, pane: 'profile' }),
      }),
    },
    {
      id: 'rule-check',
      base: () => ({
        label: 'Check a user against a rule',
        detail: 'Clause by clause. You pick both.',
        action: {
          kind: 'choose',
          chooser: 'user',
          opens: 'user',
          then: {
            chooser: 'rule',
            title: (first) => `Check ${first.name} against a rule`,
            to: (user, rule) => ruleCheck(user.id, rule.id),
          },
        },
      }),
      user: (s) => ({
        label: `Check ${s.name} against a rule`,
        detail: 'You pick the rule.',
        action: checkAgainstRule(s),
      }),
    },
    {
      id: 'activity',
      base: () => ({
        label: 'View a user’s activity',
        detail: 'Changes, sign-ins and apps opened, and who made each change.',
        action: {
          kind: 'choose',
          chooser: 'user',
          opens: 'user',
          to: (p) => ({ type: 'user', id: p.id, pane: 'activity' }),
        },
      }),
      user: (s) => ({
        label: `View ${poss(s.name)} activity`,
        detail: 'Changes, sign-ins and apps opened, and who made each change.',
        action: go({ type: 'user', id: s.id, pane: 'activity' }),
      }),
    },
    {
      id: 'sign-in-trouble',
      base: () => ({
        label: 'Find who was refused or locked out today',
        detail: 'Across the org, and what they share. 1 read; more on a busy day.',
        action: go({ type: 'user', report: 'sign-in-trouble' }),
      }),
    },
  ],
  groups: [
    {
      id: 'members',
      base: () => ({
        label: 'View group members and sources',
        detail: 'And what put each one there.',
        action: {
          kind: 'choose',
          chooser: 'group',
          opens: 'group',
          note: MEMBERS_NOTE,
          to: (p) => ({ type: 'group', id: p.id }),
        },
      }),
      group: (s, facts) => ({
        label: `View ${poss(s.name)} members and sources`,
        detail: membersDetail(facts),
        action: go({ type: 'group', id: s.id }),
      }),
    },
    {
      id: 'dormant',
      base: () => ({
        label: 'Find dormant members',
        detail: `${lastLoginFilterLabel(DORMANT)}.`,
        action: {
          kind: 'choose',
          chooser: 'group',
          opens: 'group',
          note: DORMANT_NOTE,
          to: (p) => dormantIntent(p.id),
        },
      }),
      group: (s, facts) => ({
        label: `Find dormant members of ${s.name}`,
        detail:
          facts.memberCount === null
            ? `${lastLoginFilterLabel(DORMANT)}. ${DORMANT_NOTE}`
            : rosterSpend(facts.memberCount),
        action: go(dormantIntent(s.id)),
      }),
    },
    {
      id: 'rules',
      base: () => ({
        label: 'View rules around a group',
        detail: 'Rules that fill it or read it.',
        action: {
          kind: 'choose',
          chooser: 'group',
          opens: 'group',
          to: (p) => ({ type: 'group', id: p.id, pane: 'rules' }),
        },
      }),
      group: (s) => ({
        label: `View rules around ${s.name}`,
        detail: 'Rules that fill it or read it.',
        action: go({ type: 'group', id: s.id, pane: 'rules' }),
      }),
    },
    {
      id: 'access',
      base: () => ({
        label: 'Gain insight into group access',
        detail: 'Apps it assigns, admin roles, push.',
        action: {
          kind: 'choose',
          chooser: 'group',
          opens: 'group',
          to: (p) => ({ type: 'group', id: p.id, pane: 'access' }),
        },
      }),
      group: (s) => ({
        label: `Gain insight into ${poss(s.name)} access`,
        detail: 'Apps it assigns, admin roles, push.',
        action: go({ type: 'group', id: s.id, pane: 'access' }),
      }),
    },
    BUILD('Preview who it adds first.'),
    {
      id: 'membership',
      base: () => ({
        label: 'Check a user’s membership',
        detail: 'Why in it, or not. You pick both.',
        action: {
          kind: 'choose',
          chooser: 'group',
          opens: 'user',
          then: {
            chooser: 'user',
            title: (first) => `Check a user’s membership in ${first.name}`,
            to: (group, user) => groupCheck(user.id, group),
          },
        },
      }),
      group: checkMembership,
      user: (s) => ({
        label: `Check ${poss(s.name)} membership in a group`,
        detail: 'You pick the group.',
        action: checkOwnMembership(s),
      }),
    },
    {
      id: 'mfa',
      base: () => ({
        label: 'Gain insight into MFA coverage',
        detail: 'No-MFA members. The scan waits for its confirm.',
        action: {
          kind: 'choose',
          chooser: 'group',
          opens: 'group',
          note: MFA_NOTE,
          to: (p) => mfaIntent(p.id),
        },
      }),
      group: (s, facts) => ({
        label: `Gain insight into ${poss(s.name)} MFA coverage`,
        detail: mfaDetail(facts),
        action: go(mfaIntent(s.id)),
      }),
    },
    {
      id: 'makeup',
      base: () => ({
        label: 'Gain insight into group makeup',
        detail: 'How members split by profile value.',
        action: {
          kind: 'choose',
          chooser: 'group',
          opens: 'group',
          to: (p) => ({ type: 'group', id: p.id, pane: 'insights' }),
        },
      }),
      group: (s) => ({
        label: `Gain insight into ${poss(s.name)} makeup`,
        detail: 'How members split by profile value.',
        action: go({ type: 'group', id: s.id, pane: 'insights' }),
      }),
    },
    {
      id: 'changes',
      base: () => ({
        label: 'View group changes',
        detail: 'Who joined or left, and the person, rule or automation behind it.',
        action: {
          kind: 'choose',
          chooser: 'group',
          opens: 'group',
          to: (p) => ({ type: 'group', id: p.id, pane: 'activity' }),
        },
      }),
      group: (s) => ({
        label: `View ${poss(s.name)} changes`,
        detail: 'Who joined or left, and the person, rule or automation behind it.',
        action: go({ type: 'group', id: s.id, pane: 'activity' }),
      }),
    },
  ],
  apps: [
    {
      id: 'who-gets',
      base: () => ({
        label: 'View who gets an app',
        detail: 'Assigning groups, in order, and problems.',
        action: {
          kind: 'choose',
          chooser: 'app',
          opens: 'app',
          to: (p) => ({ type: 'app', id: p.id }),
        },
      }),
    },
    {
      id: 'changes',
      base: () => ({
        label: 'View app changes',
        detail: `Who or what changed it, in the last ${SYSTEM_LOG_RETENTION_DAYS} days.`,
        action: {
          kind: 'choose',
          chooser: 'app',
          opens: 'app',
          to: (p) => ({ type: 'app', id: p.id, pane: 'activity' }),
        },
      }),
    },
    {
      id: 'fit-groups',
      base: () => ({
        label: 'Find assignments a group could hold',
        detail: 'Assignments one group covers. Runs the Profiles scan.',
        action: {
          kind: 'choose',
          chooser: 'app',
          opens: 'app',
          note: SCAN_NOTE,
          to: (p) => ({ type: 'app', id: p.id, pane: 'profiles', scan: true }),
        },
      }),
    },
  ],
  rules: [
    BUILD('Blocks or text; preview who it adds.'),
    {
      id: 'rule-check',
      base: () => ({
        label: 'Check a rule against a user',
        detail: 'Clause by clause. You pick both.',
        action: {
          kind: 'choose',
          chooser: 'rule',
          opens: 'rule',
          then: {
            chooser: 'user',
            title: (first) => `Check ${first.name} against a user`,
            to: (rule, user) => ruleVerb(rule.id, { verb: 'check-user', userId: user.id }),
          },
        },
      }),
      user: (s) => ({
        label: `Check a rule against ${s.name}`,
        detail: 'You pick the rule.',
        action: checkAgainstRule(s),
      }),
    },
    {
      id: 'read',
      base: () => ({
        label: 'View a rule in plain words',
        detail: 'Condition, target groups, conflicts.',
        action: {
          kind: 'choose',
          chooser: 'rule',
          opens: 'rule',
          to: (p) => ({ type: 'rule', id: p.id }),
        },
      }),
    },
    {
      id: 'targets',
      base: () => ({
        label: 'Change a rule’s target groups',
        detail: 'Opens Edit groups, on a rule that is not Broken. Writes after confirm.',
        action: {
          kind: 'choose',
          chooser: 'rule',
          opens: 'rule',
          to: (p) => ruleVerb(p.id, { verb: 'edit-targets' }),
        },
      }),
    },
    {
      id: 'sole-members',
      base: () => ({
        label: 'View members a rule alone holds',
        detail:
          'They stay in the group if the rule is turned off. Runs Preview impact, on a rule with target groups.',
        action: {
          kind: 'choose',
          chooser: 'rule',
          opens: 'rule',
          note: IMPACT_NOTE,
          to: (p) => ruleVerb(p.id, { verb: 'preview-impact' }),
        },
      }),
    },
  ],
  policies: [
    {
      id: 'expressions',
      base: () => ({
        label: 'View policy expressions',
        detail: 'A sign-on policy’s rules as sentences.',
        action: {
          kind: 'choose',
          chooser: 'policy',
          opens: 'policy',
          to: (p) => ({ type: 'policy', id: p.id }),
        },
      }),
    },
    {
      id: 'draft-expression',
      base: () => ({
        label: 'Draft a sign-in expression',
        detail:
          'Draft a change, on a readable expression in a policy that states its kind. Nothing is written to Okta.',
        action: {
          kind: 'choose',
          chooser: 'policy',
          opens: 'policy',
          to: (p) => ({ type: 'policy', id: p.id }),
        },
      }),
    },
  ],
};

/** The kind a navigation lands on, as the shell's handlers are keyed. */
function destinationOf(intent: NavigationIntent): EntityType | 'rule-draft' | 'users-report' {
  if (intent.type === 'rule' && 'draft' in intent && intent.draft) return 'rule-draft';
  if (intent.type === 'user' && 'report' in intent) return 'users-report';
  return intent.type;
}

/** Whether a destination kind can be opened in this build. */
const opens = (
  kind: EntityType | 'rule-draft' | 'users-report',
  caps: TaskCapabilities,
): boolean =>
  kind === 'rule-draft'
    ? caps.canDraftRule()
    : kind === 'users-report'
      ? caps.canOpenUsersReport()
      : caps.canNavigateTo(kind);

/**
 * Whether one press of a row can do what it says in this build.
 *
 * @param action - The row's press.
 * @param caps - What this build can open.
 */
export function isAvailable(action: TaskAction, caps: TaskCapabilities): boolean {
  switch (action.kind) {
    case 'navigate':
      return opens(destinationOf(action.intent), caps);
    case 'choose':
      // A chooser searches only a kind the build can open, so every chooser and the
      // destination must open.
      return (
        caps.canNavigateTo(action.chooser) &&
        (!action.then || caps.canNavigateTo(action.then.chooser)) &&
        opens(action.opens, caps)
      );
  }
}

/**
 * A kind's rows, with or without a subject in use.
 *
 * @param kind - The kind on the spine.
 * @param subject - Home's subject, or `null`.
 * @param facts - What is in memory about the subject.
 * @param caps - What this build can open; a row it cannot honour is omitted.
 * @returns The rows; with a subject of another kind, the rows that involve it
 * are in `cross` and the rest in `rows`.
 */
export function tasksFor(
  kind: TaskKind,
  subject: SubjectRef | null,
  facts: TaskFacts,
  caps: TaskCapabilities,
): TaskListView {
  const keep = (views: TaskRowView[]) => views.filter((view) => isAvailable(view.action, caps));
  const view = (def: TaskDef, variant: Variant, named = false): TaskRowView => ({
    id: def.id,
    ...variant,
    named,
  });
  const defs = TASKS[kind];

  if (!subject) return { cross: [], rows: keep(defs.map((def) => view(def, def.base(facts)))) };

  const withSubject = (def: TaskDef) => (subject.kind === 'user' ? def.user : def.group);
  if (SUBJECT_TASK_KIND[subject.kind] === kind) {
    // On the subject's own kind every row is about the subject; a row about no
    // one in particular (an org-wide report) waits until no one is in use.
    return {
      cross: [],
      rows: keep(
        defs.flatMap((def) => {
          const variant = withSubject(def);
          return variant ? [view(def, variant(subject, facts), true)] : [];
        }),
      ),
    };
  }

  const cross: TaskRowView[] = [];
  const rows: TaskRowView[] = [];
  for (const def of defs) {
    const named = withSubject(def);
    if (named) cross.push(view(def, named(subject, facts), true));
    else rows.push(view(def, def.base(facts)));
  }
  return { cross: keep(cross), rows: keep(rows) };
}
