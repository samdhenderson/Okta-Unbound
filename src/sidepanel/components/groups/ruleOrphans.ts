/**
 * @module sidepanel/components/groups/ruleOrphans
 * @description The joins that need the rules payload: which groups nothing
 * fills, and which app access nothing maintains. Pure, React-free, and read
 * entirely from the org snapshot, so every answer costs zero requests.
 *
 * A group is *filled* only when a rule **assigns** users to it
 * (`actions.assignUserToGroups.groupIds`). A group merely named in a condition
 * is read by that rule, not filled by it; conflating the two would report a
 * load-bearing group as unmaintained.
 *
 * These joins answer "no group rule fills this" and nothing stronger —
 * Workflows, SCIM, HR provisioning, direct API writes and IdP sync are all
 * invisible here — so surfaces render {@link CLEANUP_CAVEAT} or
 * {@link APP_ACCESS_CAVEAT} verbatim. {@link findDormantAccess} is the one
 * exception: `lastMembershipUpdated` does move for every one of those write
 * paths, so it carries its own clock, threshold and caveat.
 */
import { pluralize } from '../../../shared/utils/plural';
import { splitShardedId } from '../../../shared/snapshot/types';

/**
 * The sentence every surface built on this module shows before a reader acts on
 * it. Lives beside the joins so a second consumer inherits it.
 */
export const INVISIBLE_MAINTAINERS =
  'Okta Workflows, SCIM and HR provisioning, direct API writes, and IdP group sync ' +
  'can all fill a group without leaving anything here to see.';

/**
 * The population limit on everything drawn from the `appGroups` collection: the
 * snapshot walks `/api/v1/apps/{id}/groups` only for group-push apps
 * (`APP_GROUPS_SPEC.shards`), so elsewhere an absent assignment means *nobody
 * asked*, not *nothing is assigned*.
 */
export const PUSH_APPS_ONLY =
  'Covers the apps this extension reads group assignments for — those with group ' +
  'push enabled. An app outside that set contributes nothing here.';

/** The caveat shown with the empty-groups report. */
export const CLEANUP_CAVEAT = `Findings, not a delete list. ${INVISIBLE_MAINTAINERS} ${PUSH_APPS_ONLY}`;

/** The caveat shown with the unmaintained-app-access report. */
export const APP_ACCESS_CAVEAT = `${PUSH_APPS_ONLY} ${INVISIBLE_MAINTAINERS}`;

/** The minimum a group row must expose for these joins. */
export interface OrphanCandidateGroup {
  /** Okta group id. */
  id: string;
  /** Group name, for display. */
  name: string;
  /**
   * Members Okta reports for the group, or `null` when the row carried no
   * `_embedded.stats`. `null` is an unread count, not an empty group: every
   * count-dependent join here leaves such a row out rather than guess its size.
   */
  memberCount: number | null;
  /**
   * Okta's source classification. `APP_GROUP` and `BUILT_IN` rows are mastered
   * elsewhere, so neither is waiting for a rule and neither is a finding —
   * except in {@link findDormantAccess}, which labels an `APP_GROUP` instead of
   * dropping it.
   */
  type?: string;
  /**
   * Okta's `lastMembershipUpdated`, as the string the response carried — that is
   * what `oktaGroupSchema` validates and what the snapshot stores. Okta
   * guarantees neither its presence nor its format, so
   * {@link findDormantAccess} treats anything unparseable as *no evidence*
   * rather than as silence.
   */
  lastMembershipUpdated?: string;
}

/** The minimum a rule row must expose: the groups it assigns users to. */
export interface RuleAssignment {
  /** Group ids the rule adds users to. May be empty. */
  groupIds: readonly string[];
}

/** A rule row for the missing-target join: its assignments, plus who to blame. */
export interface RuleTargets extends RuleAssignment {
  /** Okta rule id. */
  id: string;
  /** Rule name, for display. */
  name: string;
}

/** One rule whose assignment list names a group the org no longer has. */
export interface MissingTargetFinding {
  /** Okta rule id. */
  id: string;
  /** Rule name. */
  name: string;
  /** The target ids with no group behind them, in the rule's own order. */
  missingGroupIds: string[];
}

/** One group a report lists, with the line shown under its name. */
export interface GroupFinding {
  /** Okta group id — the navigation target. */
  id: string;
  /** Group name. */
  name: string;
  /** The one-line explanation under the name. */
  detail: string;
}

/** The set of group ids at least one rule assigns users to. */
export function groupIdsFilledByRules(rules: readonly RuleAssignment[]): Set<string> {
  const filled = new Set<string>();
  for (const rule of rules) {
    for (const groupId of rule.groupIds) filled.add(groupId);
  }
  return filled;
}

/**
 * Invert the stored app-group assignments: which apps each group carries access
 * to.
 *
 * Reads record ids, not entities. Okta returns the assigned group's id as the
 * assignment's own `id`, so the app is recoverable only from the snapshot's
 * compound key (`${appId}::${groupId}`) — see `APP_GROUPS_SPEC`.
 *
 * @param recordIds - Snapshot record ids from the `appGroups` collection.
 * @param appNames - App id → display name.
 * @returns Group id → app names, in stored order. An app the inventory does not
 * name falls back to its id rather than being dropped.
 */
export function appNamesByGroup(
  recordIds: readonly string[],
  appNames: ReadonlyMap<string, string>,
): Map<string, string[]> {
  const byGroup = new Map<string, string[]>();
  for (const recordId of recordIds) {
    const split = splitShardedId(recordId);
    if (!split) continue;
    const names = byGroup.get(split.entityId);
    const name = appNames.get(split.shardKey) ?? split.shardKey;
    if (names) names.push(name);
    else byGroup.set(split.entityId, [name]);
  }
  return byGroup;
}

/**
 * Rules that assign users into a group the org no longer has.
 *
 * Okta does not validate `actions.assignUserToGroups.groupIds` against the
 * group inventory on read, so a rule whose target was deleted still lists it,
 * still reports `ACTIVE`, and does nothing.
 *
 * The finding is an id that is *absent*, which means nothing unless the walk
 * that would have supplied it finished — against a half-read inventory every
 * rule looks broken. An incomplete walk therefore suppresses the join entirely
 * rather than softening its wording.
 *
 * @param rules - Rule rows, each carrying its identity and its assignments.
 * @param knownGroupIds - Every group id the snapshot holds.
 * @param groupWalkComplete - Whether the group walk finished. When `false`, the
 * result is empty.
 * @returns One finding per rule with at least one missing target, in input
 * order.
 */
export function findRulesWithMissingTargets(
  rules: readonly RuleTargets[],
  knownGroupIds: ReadonlySet<string>,
  groupWalkComplete: boolean,
): MissingTargetFinding[] {
  if (!groupWalkComplete) return [];
  const findings: MissingTargetFinding[] = [];
  for (const rule of rules) {
    const missingGroupIds = rule.groupIds.filter((id) => !knownGroupIds.has(id));
    if (missingGroupIds.length > 0) {
      findings.push({ id: rule.id, name: rule.name, missingGroupIds });
    }
  }
  return findings;
}

/** A candidate whose member count was read. */
type CountedGroup = OrphanCandidateGroup & { memberCount: number };

/**
 * Whether Okta reported this group's member count. Every join below that reads
 * the count filters on this first, so an unread count is never taken for `0`.
 */
function hasCount(group: OrphanCandidateGroup): group is CountedGroup {
  return group.memberCount !== null;
}

/** Sort findings by name, so the same org produces the same list twice running. */
function byName(a: GroupFinding, b: GroupFinding): number {
  return a.name.localeCompare(b.name);
}

/**
 * Groups with nothing in them and nothing filling them: empty, unfilled by any
 * rule, not app-sourced, and carrying no app access. A group assigned to an app
 * is load-bearing even while empty — deleting it revokes the access it holds
 * open. A group whose member count was not read is not empty and is left out.
 *
 * @param groups - Group rows from the snapshot.
 * @param filledGroupIds - From {@link groupIdsFilledByRules}.
 * @param appLinkedGroupIds - Group ids with a stored app assignment.
 * @returns The findings, sorted by name.
 */
export function findCleanupCandidates(
  groups: readonly OrphanCandidateGroup[],
  filledGroupIds: ReadonlySet<string>,
  appLinkedGroupIds: ReadonlySet<string>,
): GroupFinding[] {
  return groups
    .filter(hasCount)
    .filter(
      (group) =>
        group.memberCount === 0 &&
        group.type !== 'APP_GROUP' &&
        group.type !== 'BUILT_IN' &&
        !filledGroupIds.has(group.id) &&
        !appLinkedGroupIds.has(group.id),
    )
    .map((group) => ({
      id: group.id,
      name: group.name,
      detail: 'No members · no rule fills it · no app assigned',
    }))
    .sort(byName);
}

/**
 * Groups that grant app access and that no rule fills: membership is unmanaged
 * while an app is held open. Empty groups are excluded — they are
 * {@link findCleanupCandidates}'s subject and carry no consequence here — and so
 * are groups whose member count was not read.
 *
 * @param groups - Group rows from the snapshot.
 * @param filledGroupIds - From {@link groupIdsFilledByRules}.
 * @param appsByGroup - From {@link appNamesByGroup}.
 * @returns The findings, largest membership first.
 */
export function findUnmaintainedAppAccess(
  groups: readonly OrphanCandidateGroup[],
  filledGroupIds: ReadonlySet<string>,
  appsByGroup: ReadonlyMap<string, readonly string[]>,
): GroupFinding[] {
  return groups
    .filter(hasCount)
    .filter(
      (group) =>
        group.memberCount > 0 && !filledGroupIds.has(group.id) && appsByGroup.has(group.id),
    )
    .map((group) => {
      const apps = appsByGroup.get(group.id) ?? [];
      const members = `${group.memberCount.toLocaleString()} ${group.memberCount === 1 ? 'member' : 'members'}`;
      return {
        id: group.id,
        name: group.name,
        detail: `${members} · ${apps.join(', ')}`,
        memberCount: group.memberCount,
      };
    })
    .sort((a, b) => b.memberCount - a.memberCount || byName(a, b))
    .map(({ id, name, detail }) => ({ id, name, detail }));
}

/**
 * Replaces {@link INVISIBLE_MAINTAINERS} for the dormant report.
 * `lastMembershipUpdated` does see the write paths that caveat warns about, so
 * this sentence names what the date genuinely cannot show instead.
 */
export const DORMANT_MAINTAINERS =
  'Okta Workflows, SCIM and HR provisioning, direct API writes and IdP group sync ' +
  'all move a group’s membership date, so none of them has written to this group ' +
  'either. What the date cannot show is a maintainer who reviewed the roster and ' +
  'correctly changed nothing.';

/**
 * Why an app-sourced row is a different fact. `APP_GROUP` rows are labelled
 * rather than excluded: an app group granting access from a dead source
 * directory is among the more serious findings this report can make.
 */
export const APP_SOURCED_NOTE =
  'Rows marked app-sourced are mastered by another directory: the quiet is that ' +
  'directory’s, not an administrator’s.';

/**
 * Names the clock the dormant report is measured on. The claim is only true as
 * of the last full walk, never as of today.
 *
 * @param when - The formatted date of the last completed group walk.
 */
export const dormantClockNote = (when: string): string =>
  `Measured from the last complete read of your groups, ${when} — not from today. ` +
  `A membership change since then is not yet visible here.`;

/**
 * The caveat shown with the dormant-access report. {@link PUSH_APPS_ONLY} still
 * applies: the population comes out of the `appGroups` collection either way.
 *
 * @param when - The formatted date of the last completed group walk.
 */
export const dormantAccessCaveat = (when: string): string =>
  `${dormantClockNote(when)} ${DORMANT_MAINTAINERS} ${APP_SOURCED_NOTE} ${PUSH_APPS_ONLY}`;

/**
 * The caveat for the state where there is no anchor to name. With no usable
 * anchor the report states no number and lists no names, so the clock sentence
 * has no date to carry; everything still true about the population is kept.
 */
export const DORMANT_ACCESS_CAVEAT_UNANCHORED = `${DORMANT_MAINTAINERS} ${APP_SOURCED_NOTE} ${PUSH_APPS_ONLY}`;

/** One day, in milliseconds — the unit both clocks below are expressed in. */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How long a group's membership must have been silent before the silence is a
 * finding.
 *
 * This number stays local and is never promoted to a shared staleness window:
 * sharing one constant across two clocks is what produced `D-077`. 180 days is
 * two joiner–mover–leaver cycles, reasoning rather than a measured distribution;
 * every row shows its actual age so a reader judges the interval instead of the
 * cutoff.
 */
export const DORMANT_ACCESS_DAYS = 180;

/**
 * How stale the anchor itself may be before the report is withheld entirely.
 *
 * Dormancy is measured from the last complete group walk, never from now: a
 * delta can leave a stored `lastMembershipUpdated` frozen (`D-076`), and every
 * resulting false "dormant" would be a group that is actually churning. 30 days
 * keeps the anchor's own lag an order of magnitude below
 * {@link DORMANT_ACCESS_DAYS}.
 */
export const DORMANT_ANCHOR_MAX_AGE_DAYS = 30;

/**
 * What the dormant report says instead of a number when it has never had an
 * anchor at all. Shaped like `countResolution`'s unread-collection sentences.
 */
export const DORMANT_ANCHOR_UNREAD_NOTE =
  'Needs a complete read of your groups, which has not finished yet.';

/**
 * What the dormant report says when its anchor is too old to certify a silence.
 * Names the date, so the reader can see how far behind the snapshot is.
 *
 * @param when - The formatted date of the last completed group walk.
 */
export const dormantStaleAnchorNote = (when: string): string =>
  `Needs a complete read of your groups from the last ${DORMANT_ANCHOR_MAX_AGE_DAYS} days. ` +
  `The last one finished ${when}.`;

/** Why an anchor cannot be used: never walked at all, or walked too long ago. */
export type DormantAnchorReason = 'never-walked' | 'stale';

/**
 * The clock the dormant report is measured on, or why there is not one. A union
 * rather than a nullable number: the copy tells the two failures apart.
 */
export type DormantAnchor =
  | { usable: true; at: number; reason?: undefined }
  | { usable: false; at: number | null; reason: DormantAnchorReason };

/**
 * Decide whether the last full group walk can anchor a dormancy claim.
 *
 * `now` is the only wall clock in this module, and it measures the *anchor's*
 * age — never a group's dormancy, which is measured against
 * {@link DormantAnchor.at}.
 *
 * @param lastFullWalkAt - Epoch millis of the last completed group walk, or
 * `null` when the collection has never been fully read.
 * @param now - Current epoch millis.
 * @returns The anchor, or the reason there is not one.
 */
export function resolveDormantAnchor(lastFullWalkAt: number | null, now: number): DormantAnchor {
  if (lastFullWalkAt === null) return { usable: false, at: null, reason: 'never-walked' };
  if (now - lastFullWalkAt > DORMANT_ANCHOR_MAX_AGE_DAYS * DAY_MS) {
    return { usable: false, at: lastFullWalkAt, reason: 'stale' };
  }
  return { usable: true, at: lastFullWalkAt };
}

/**
 * The line the dormant report shows in place of a number, for an unusable
 * anchor.
 *
 * @param reason - From {@link DormantAnchor.reason}.
 * @param when - The formatted date of the last completed group walk. Unused for
 * `never-walked`, where there is no date to name.
 * @returns The sentence saying which read is missing.
 */
export function dormantAnchorNote(reason: DormantAnchorReason, when: string): string {
  return reason === 'never-walked' ? DORMANT_ANCHOR_UNREAD_NOTE : dormantStaleAnchorNote(when);
}

/**
 * A span of silence, in the coarsest unit that still reads as a fact — "6
 * months" invites judgement where "187 days" invites arithmetic.
 *
 * @param days - Whole or fractional days of silence.
 * @returns A phrase like `6 months` or `2 years`.
 */
export function describeDormancy(days: number): string {
  const years = Math.floor(days / 365);
  if (years >= 1) return pluralize(years, 'year');
  return pluralize(Math.max(1, Math.floor(days / 30)), 'month');
}

/**
 * The dormant report's row label, derived from {@link DORMANT_ACCESS_DAYS} so it
 * cannot drift from the cutoff it states.
 *
 * @returns e.g. `App access with no membership change in 6 months`.
 */
export function dormantAccessLabel(): string {
  return `App access with no membership change in ${describeDormancy(DORMANT_ACCESS_DAYS)}`;
}

/**
 * Groups that grant app access, that no rule fills, and into which **no
 * membership write has landed** for {@link DORMANT_ACCESS_DAYS} days.
 *
 * A stronger claim than {@link findUnmaintainedAppAccess}: Workflows, SCIM, HR
 * provisioning, direct API writes and IdP sync all move
 * `lastMembershipUpdated`, so a silent date is a fact about the org rather than
 * about this app's visibility. Three constraints keep it honest — the clock is
 * `anchorAt`, never `Date.now()`; the threshold is this report's own; and
 * {@link DORMANT_MAINTAINERS} states on every row that the field records writes,
 * not attention.
 *
 * A row whose `lastMembershipUpdated` is absent or unparseable is **excluded**:
 * the schema types it as a string, not a date, and an unreadable date is not
 * evidence of silence. A row whose member count was not read is excluded too.
 * `APP_GROUP` rows stay in, carrying an `app-sourced` marker, since this report
 * proposes no deletion.
 *
 * @param groups - Group rows from the snapshot.
 * @param filledGroupIds - From {@link groupIdsFilledByRules}.
 * @param appsByGroup - From {@link appNamesByGroup}.
 * @param anchorAt - Epoch millis of the last completed group walk, from a
 * {@link DormantAnchor} the caller has already found usable.
 * @returns The findings, longest silence first, then member count, then name.
 */
export function findDormantAccess(
  groups: readonly OrphanCandidateGroup[],
  filledGroupIds: ReadonlySet<string>,
  appsByGroup: ReadonlyMap<string, readonly string[]>,
  anchorAt: number,
): GroupFinding[] {
  const threshold = DORMANT_ACCESS_DAYS * DAY_MS;
  return groups
    .filter(hasCount)
    .filter(
      (group) =>
        group.memberCount > 0 && !filledGroupIds.has(group.id) && appsByGroup.has(group.id),
    )
    .map((group) => {
      const changedAt = group.lastMembershipUpdated
        ? Date.parse(group.lastMembershipUpdated)
        : Number.NaN;
      return { group, silentFor: anchorAt - changedAt };
    })
    .filter(({ silentFor }) => Number.isFinite(silentFor) && silentFor >= threshold)
    .sort(
      (a, b) =>
        b.silentFor - a.silentFor ||
        b.group.memberCount - a.group.memberCount ||
        a.group.name.localeCompare(b.group.name),
    )
    .map(({ group, silentFor }) => {
      const apps = appsByGroup.get(group.id) ?? [];
      const parts = [
        pluralize(group.memberCount, 'member'),
        apps.join(', '),
        `no membership change in ${describeDormancy(silentFor / DAY_MS)}`,
      ];
      if (group.type === 'APP_GROUP') parts.push('app-sourced');
      return { id: group.id, name: group.name, detail: parts.join(' · ') };
    });
}
