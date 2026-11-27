/**
 * @module sidepanel/components/apps/detail/appAccess
 * @description The app detail rung's Access answer, built without a request:
 * which groups an app is assigned to, in priority order, what fills each of
 * them, which app attributes each sets — and the health checks that read across
 * them.
 *
 * Pure: assignments, groups, rules and apps in, plain data out. No JSX, no
 * copy. Every finding is a reason code with the ids and values it names, and
 * the prose is rendered from it in {@link module:sidepanel/components/apps/detail/appAccessText},
 * so the wording can change without moving a check (`docs/claims.md`).
 *
 * What it will not claim:
 *
 * - A **member count** it was not given. `memberCount: null` is an unread
 *   count, never an empty group; the empty-group check fires on a known `0` only.
 * - That a group is **filled only by hand**. A group no rule targets has its
 *   members added directly — by an admin, the API, or a workflow — and the model
 *   says exactly that, never "by hand".
 * - **Individual assignments** before they were counted. `individualCount`
 *   `undefined` means the walk has not run, and that check is reported as
 *   pending, never as passed.
 * - A **priority winner** where Okta did not report every setter's priority,
 *   or for an array attribute, whose groups Okta may combine rather than rank.
 *
 * Group names, rule names, rule expressions and attribute values are tenant
 * data: carried as values, never interpreted, and this module logs nothing.
 */
import type { GroupRuleStatus, GroupType, OktaGroupRule } from '../../../../shared/types';
import type { OktaAppGroupAssignment, OktaAppListItem } from '../../../../shared/schemas/okta';
import type { RawOktaGroup } from '../../groups/groupSummary';
import { expressionText } from '../../../../shared/ruleUtils';

/** The Okta `name` of the Active Directory app — the app type key, not a label. */
export const ACTIVE_DIRECTORY_APP_NAME = 'active_directory';

/** One rule that adds people to a group. */
export interface AccessRule {
  /** Okta rule id. */
  id: string;
  /** The rule's name. Tenant data. */
  name: string;
  /** The rule's status, exactly as Okta reported it. */
  status: GroupRuleStatus;
  /** The rule's condition expression; `''` when Okta sent none. Tenant data. */
  expression: string;
}

/**
 * What decides a group's membership.
 *
 * - `rules` — at least one group rule targets the group. Members may also have
 *   been added directly; the model does not claim otherwise.
 * - `direct` — an Okta group no rule targets: every member was added directly.
 * - `directory` — an app group mastered by Active Directory.
 * - `app` — an app group filled by another application (chained provisioning).
 *   `appLabel` is `null` when the snapshot does not hold that app.
 * - `own-app` — an app group sourced from this same app.
 * - `built-in` — Okta's built-in group (Everyone).
 * - `unknown` — the group is not in the org snapshot, so nothing is known about it.
 */
export type GroupFill =
  | { kind: 'rules'; rules: AccessRule[] }
  | { kind: 'direct' }
  | { kind: 'directory'; appId: string; appLabel: string }
  | { kind: 'app'; appId: string | null; appLabel: string | null }
  | { kind: 'own-app' }
  | { kind: 'built-in' }
  | { kind: 'unknown' };

/** One app attribute a group assignment sets. */
export interface AppAttribute {
  /** The app profile property name. Tenant data. */
  key: string;
  /** The value the assignment sets — any JSON value Okta returned, never `null`. */
  value: unknown;
}

/** One assigned group, as the Access tree draws it. */
export interface AccessGroupRow {
  /** Okta group id. */
  groupId: string;
  /** The group's name, or `null` when the snapshot does not hold the group. */
  name: string | null;
  /** The group's type, or `null` when the snapshot does not hold the group. */
  type: GroupType | null;
  /** Members, from `expand=stats`; `null` is unread, never zero. */
  memberCount: number | null;
  /** The assignment's `priority` as Okta reported it — lower wins — or `null`. */
  priority: number | null;
  /**
   * The group's position in priority order, 1 first, among the groups whose
   * priority Okta reported — groups with equal priority share a rank; `null`
   * for a group without one.
   */
  rank: number | null;
  /** What fills the group. */
  fill: GroupFill;
  /** The app attributes the assignment sets, in key order. */
  attributes: AppAttribute[];
}

/** One group setting a contested attribute. */
export interface AttributeSetter {
  groupId: string;
  groupName: string | null;
  /** The value this group sets. */
  value: unknown;
  /** The group's rank, or `null` when Okta reported no priority for it. */
  rank: number | null;
}

/**
 * A health check that found something, as a reason code plus what it names.
 *
 * - `empty-group` — an assigned group with a known zero members.
 * - `rules-not-active` — every rule targeting the group is `INACTIVE` or
 *   `INVALID`, so no rule adds anyone to it now.
 * - `filled-by-app` — the group is filled by another application.
 * - `individual-alongside-groups` — people hold individual assignments on an app
 *   that is also assigned to groups.
 * - `attribute-priority` — one attribute set to different values by different
 *   groups. `winnerGroupId` is `null` when a setter's priority was not reported,
 *   or when the highest priority is shared.
 */
export type AccessFinding =
  | { code: 'empty-group'; groupId: string; groupName: string | null }
  | {
      code: 'rules-not-active';
      groupId: string;
      groupName: string | null;
      rules: Array<Pick<AccessRule, 'id' | 'name' | 'status'>>;
    }
  | {
      code: 'filled-by-app';
      groupId: string;
      groupName: string | null;
      appId: string | null;
      appLabel: string | null;
    }
  | { code: 'individual-alongside-groups'; individualCount: number; groupCount: number }
  | {
      code: 'attribute-priority';
      attribute: string;
      setters: AttributeSetter[];
      winnerGroupId: string | null;
    };

/**
 * Where the individual-assignment check stands.
 *
 * - `pending` — the assigned users have not been counted, so the check has not run.
 * - `ran` — it ran; a positive count is a finding in {@link AppAccessModel.findings}.
 * - `not-applicable` — no group is assigned, so there is nothing to sit alongside.
 */
export type IndividualCheckState = 'pending' | 'ran' | 'not-applicable';

/** How many assigned groups each fill accounts for. */
export interface FillTally {
  /** Groups at least one rule targets. */
  ruleGroups: number;
  /** The distinct rules targeting those groups. */
  rules: number;
  direct: number;
  directory: number;
  /** Groups filled by another app (chained provisioning). */
  app: number;
  /** Groups sourced from this same app. */
  ownApp: number;
  builtIn: number;
  unknown: number;
}

/** The whole Access answer for one app. */
export interface AppAccessModel {
  /** Assigned groups, in priority order; groups without a priority last, by name. */
  groups: AccessGroupRow[];
  /** Findings, in check order. Empty is a real answer only alongside {@link individualCheck}. */
  findings: AccessFinding[];
  /** Where the one check that needs a read stands. */
  individualCheck: IndividualCheckState;
  /** The tally the summary sentence states. */
  tally: FillTally;
}

/** The inputs {@link buildAppAccess} reads. */
export interface AppAccessInput {
  /** The app being described. */
  appId: string;
  /** Its group assignments — from the snapshot or the live walk; the same shape either way. */
  assignments: readonly OktaAppGroupAssignment[];
  /** Every group in the org snapshot, by id. */
  groupsById: ReadonlyMap<string, RawOktaGroup>;
  /** Every group rule in the org snapshot. */
  rules: readonly OktaGroupRule[];
  /** Every app in the org snapshot, by id — to name the app that fills an app group. */
  appsById: ReadonlyMap<string, OktaAppListItem>;
  /**
   * People holding an individual (`scope: USER`) assignment, once counted;
   * `undefined` before the walk has run.
   */
  individualCount?: number;
}

/** The app an `APP_GROUP` is sourced from: `source.id`, else the `_links.apps` href. */
function sourceAppIdOf(group: RawOktaGroup): string | null {
  if (group.source?.id) return group.source.id;
  const href = group._links?.apps?.href;
  const match = typeof href === 'string' ? href.match(/\/apps\/([^/?#]+)/) : null;
  return match ? match[1] : null;
}

/** An app's label, falling back to its type key, then `null`. */
function appLabelOf(app: OktaAppListItem | undefined): string | null {
  return app ? app.label || app.name || null : null;
}

/** Index the rules by the group ids they assign people to. */
function rulesByTarget(rules: readonly OktaGroupRule[]): Map<string, AccessRule[]> {
  const byGroup = new Map<string, AccessRule[]>();
  for (const rule of rules) {
    const targets = rule.actions?.assignUserToGroups?.groupIds;
    if (!Array.isArray(targets)) continue;
    const entry: AccessRule = {
      id: rule.id,
      name: rule.name || rule.id,
      status: rule.status,
      expression: expressionText(rule),
    };
    for (const groupId of new Set(targets)) {
      const list = byGroup.get(groupId) ?? [];
      list.push(entry);
      byGroup.set(groupId, list);
    }
  }
  return byGroup;
}

/** Decide what fills one group. */
function fillOf(
  group: RawOktaGroup | undefined,
  appId: string,
  rules: AccessRule[] | undefined,
  appsById: ReadonlyMap<string, OktaAppListItem>,
): GroupFill {
  if (!group) return { kind: 'unknown' };
  if (group.type === 'BUILT_IN') return { kind: 'built-in' };
  if (group.type === 'APP_GROUP') {
    const sourceId = sourceAppIdOf(group);
    if (sourceId === appId) return { kind: 'own-app' };
    const source = sourceId ? appsById.get(sourceId) : undefined;
    // Decided by the app's type key, never its label — a label is tenant text.
    if (source && sourceId && source.name === ACTIVE_DIRECTORY_APP_NAME) {
      return { kind: 'directory', appId: sourceId, appLabel: appLabelOf(source) ?? sourceId };
    }
    return { kind: 'app', appId: sourceId, appLabel: appLabelOf(source) };
  }
  if (rules && rules.length > 0) return { kind: 'rules', rules };
  return { kind: 'direct' };
}

/** The attributes an assignment sets: every profile key with a non-null value. */
function attributesOf(assignment: OktaAppGroupAssignment): AppAttribute[] {
  const profile = assignment.profile;
  if (!profile || typeof profile !== 'object') return [];
  return Object.entries(profile)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => ({ key, value }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** A stable comparison form for an attribute value. */
function canonical(value: unknown): string {
  return JSON.stringify(value);
}

/** Order rows by priority (reported first, lowest wins), then by name, then id. */
function byPriority(a: AccessGroupRow, b: AccessGroupRow): number {
  if (a.priority !== null && b.priority !== null && a.priority !== b.priority) {
    return a.priority - b.priority;
  }
  if (a.priority !== null && b.priority === null) return -1;
  if (a.priority === null && b.priority !== null) return 1;
  const nameOrder = (a.name ?? a.groupId).localeCompare(b.name ?? b.groupId);
  return nameOrder !== 0 ? nameOrder : a.groupId.localeCompare(b.groupId);
}

/** The attribute-priority findings across the rows, by attribute name. */
function attributeFindings(rows: AccessGroupRow[]): AccessFinding[] {
  const setters = new Map<string, AttributeSetter[]>();
  for (const row of rows) {
    for (const attribute of row.attributes) {
      const list = setters.get(attribute.key) ?? [];
      list.push({
        groupId: row.groupId,
        groupName: row.name,
        value: attribute.value,
        rank: row.rank,
      });
      setters.set(attribute.key, list);
    }
  }

  const findings: AccessFinding[] = [];
  for (const [attribute, list] of [...setters].sort(([a], [b]) => a.localeCompare(b))) {
    // An array attribute may be set to *combine* values across groups, which the
    // assignment rows do not say — so no winner can be named, and none is claimed.
    if (list.some((setter) => Array.isArray(setter.value))) continue;
    if (new Set(list.map((setter) => canonical(setter.value))).size < 2) continue;
    // A winner is named only when every setter is ranked and one rank is lowest
    // alone: a tie at the top is a tie Okta's rows do not break.
    const ranked = list.every((setter) => setter.rank !== null);
    const best = ranked ? Math.min(...list.map((setter) => setter.rank ?? 0)) : null;
    const leaders = best === null ? [] : list.filter((setter) => setter.rank === best);
    const winner = leaders.length === 1 ? leaders[0] : null;
    findings.push({
      code: 'attribute-priority',
      attribute,
      setters: [...list].sort(
        (a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER),
      ),
      winnerGroupId: winner ? winner.groupId : null,
    });
  }
  return findings;
}

/**
 * Build the Access answer for one app.
 *
 * @param input - See {@link AppAccessInput}.
 * @returns The ordered group tree, the findings and the tally. Zero requests.
 *
 * @example
 * ```ts
 * const model = buildAppAccess({ appId, assignments, groupsById, rules, appsById });
 * model.findings; // [{ code: 'empty-group', groupId: '00gFAKE…', groupName: 'Contractors' }]
 * ```
 */
export function buildAppAccess(input: AppAccessInput): AppAccessModel {
  const { appId, assignments, groupsById, appsById, individualCount } = input;
  const targeting = rulesByTarget(input.rules);

  // One row per assigned group; a group listed twice is drawn once.
  const seen = new Set<string>();
  const unranked: AccessGroupRow[] = [];
  for (const assignment of assignments) {
    if (seen.has(assignment.id)) continue;
    seen.add(assignment.id);
    const group = groupsById.get(assignment.id);
    const memberCount = group?._embedded?.stats?.usersCount;
    unranked.push({
      groupId: assignment.id,
      name: group ? group.profile?.name || group.id : null,
      type: group?.type ?? null,
      memberCount: typeof memberCount === 'number' ? memberCount : null,
      priority: typeof assignment.priority === 'number' ? assignment.priority : null,
      rank: null,
      fill: fillOf(group, appId, targeting.get(assignment.id), appsById),
      attributes: attributesOf(assignment),
    });
  }

  // Dense rank: groups Okta gave the same priority share a rank, because nothing
  // the API reports says which of them comes first.
  const sorted = unranked.sort(byPriority);
  let rank = 0;
  let lastPriority: number | null = null;
  const groups = sorted.map((row) => {
    if (row.priority === null) return row;
    if (row.priority !== lastPriority) {
      rank += 1;
      lastPriority = row.priority;
    }
    return { ...row, rank };
  });

  const findings: AccessFinding[] = [];
  for (const row of groups) {
    if (row.memberCount === 0) {
      findings.push({ code: 'empty-group', groupId: row.groupId, groupName: row.name });
    }
  }
  for (const row of groups) {
    if (row.fill.kind === 'rules' && row.fill.rules.every((rule) => rule.status !== 'ACTIVE')) {
      findings.push({
        code: 'rules-not-active',
        groupId: row.groupId,
        groupName: row.name,
        rules: row.fill.rules.map(({ id, name, status }) => ({ id, name, status })),
      });
    }
  }
  for (const row of groups) {
    if (row.fill.kind === 'app') {
      findings.push({
        code: 'filled-by-app',
        groupId: row.groupId,
        groupName: row.name,
        appId: row.fill.appId,
        appLabel: row.fill.appLabel,
      });
    }
  }

  let individualCheck: IndividualCheckState = 'not-applicable';
  if (groups.length > 0) {
    individualCheck = individualCount === undefined ? 'pending' : 'ran';
    if (individualCount !== undefined && individualCount > 0) {
      findings.push({
        code: 'individual-alongside-groups',
        individualCount,
        groupCount: groups.length,
      });
    }
  }

  findings.push(...attributeFindings(groups));

  const ruleIds = new Set<string>();
  const tally: FillTally = {
    ruleGroups: 0,
    rules: 0,
    direct: 0,
    directory: 0,
    app: 0,
    ownApp: 0,
    builtIn: 0,
    unknown: 0,
  };
  for (const row of groups) {
    switch (row.fill.kind) {
      case 'rules':
        tally.ruleGroups += 1;
        for (const rule of row.fill.rules) ruleIds.add(rule.id);
        break;
      case 'direct':
        tally.direct += 1;
        break;
      case 'directory':
        tally.directory += 1;
        break;
      case 'app':
        tally.app += 1;
        break;
      case 'own-app':
        tally.ownApp += 1;
        break;
      case 'built-in':
        tally.builtIn += 1;
        break;
      case 'unknown':
        tally.unknown += 1;
        break;
    }
  }
  tally.rules = ruleIds.size;

  return { groups, findings, individualCheck, tally };
}
