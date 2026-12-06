/**
 * @module sidepanel/components/apps/profiles/profilesModel
 * @description The Profiles pane's results, arranged by the group that fits:
 * who is already covered, who is one group away, and who can't move as-is.
 *
 * @remarks
 * - Pure: an analysis and its scan in, sections out.
 * - Every count is taken from a completed scan's outcomes, so nothing here renders before one
 *   exists.
 * - A withheld alignment yields no group sections, only the clusters, which are read rather
 *   than modelled.
 * - Values are PII: rendered, never logged.
 */
import type { GroupType } from '@/shared/types';
import type { AssignmentScanData, ScannedPerson } from '@/shared/appProfiles/assignmentScan';
import type { CanonicalValue } from '@/shared/appProfiles/profileValues';
import {
  countOutcomes,
  fitsByGroup,
  type AlignmentWithheldReason,
  type AssignmentProfileAnalysis,
  type AttributeDiff,
  type ComparisonUnknownCause,
  type DirectUserOutcome,
} from './assignmentProfiles';
import type { ExactCluster } from './profileClusters';

/** One direct user, as a results list names them. */
export interface ProfileUser {
  readonly id: string;
  readonly person: ScannedPerson | null;
}

/** Users already in groups that resolve to exactly their profile. */
export interface CoveredSet {
  /** Stable key: the sorted group ids. */
  readonly key: string;
  /** The groups they are in. */
  readonly groupIds: readonly string[];
  readonly users: readonly ProfileUser[];
}

/** One group that would resolve to exactly these users' profile. */
export interface FitGroup {
  readonly groupId: string;
  /** From the org snapshot; `null` when it does not hold the group. */
  readonly groupType: GroupType | null;
  readonly users: readonly ProfileUser[];
  /** The compared attributes this group's assignment sets, in schema order. */
  readonly sets: readonly (readonly [string, CanonicalValue])[];
}

/** One user near a group, and the one attribute that differs. */
export interface NearUser {
  readonly user: ProfileUser;
  readonly diff: AttributeDiff;
}

/** A group (or the groups they're already in) one attribute away. */
export interface NearGroup {
  /** `null` for the groups the users are already in. */
  readonly groupId: string | null;
  readonly users: readonly NearUser[];
  /** The attributes that differ, in first-seen order: what joining would change. */
  readonly attributes: readonly string[];
}

/** Users whose outcome could not be decided, by the attribute and the cause. */
export interface WithheldBucket {
  readonly attribute: string;
  readonly cause: ComparisonUnknownCause;
  readonly users: readonly ProfileUser[];
}

/** The pane's results. */
export type ProfileResults =
  | {
      readonly kind: 'asserted';
      readonly directCount: number;
      readonly covered: readonly CoveredSet[];
      readonly coveredCount: number;
      readonly fits: readonly FitGroup[];
      /** Distinct users who fit at least one group. */
      readonly fitCount: number;
      readonly near: readonly NearGroup[];
      readonly nearCount: number;
      /** The clusters holding a user nothing fits within one attribute. */
      readonly noFit: readonly ClusterRow[];
      readonly noFitCount: number;
      readonly withheld: readonly WithheldBucket[];
    }
  | {
      readonly kind: 'withheld';
      readonly reason: AlignmentWithheldReason;
      readonly directCount: number;
      readonly clusters: readonly ClusterRow[];
    };

/** One cluster, narrowed to the users a section lists. */
export interface ClusterRow {
  readonly cluster: ExactCluster;
  readonly users: readonly ProfileUser[];
}

/** Larger first; ties by the first id, so the order is stable across renders. */
function bySize<T extends { readonly users: readonly unknown[] }>(
  a: T,
  b: T,
  keyA: string,
  keyB: string,
): number {
  return b.users.length - a.users.length || (keyA < keyB ? -1 : keyA > keyB ? 1 : 0);
}

/**
 * Arrange one completed scan's analysis into the pane's sections.
 *
 * @param analysis - {@link module:sidepanel/components/apps/profiles/assignmentProfiles.analyzeAssignmentProfiles}'s answer.
 * @param data - The scan it was computed from, for the people's names.
 * @param typeOf - A group's type from the org snapshot; `null` when it holds none.
 */
export function profileResults(
  analysis: AssignmentProfileAnalysis,
  data: AssignmentScanData,
  typeOf: (groupId: string) => GroupType | null,
): ProfileResults {
  const people = new Map<string, ProfileUser>();
  for (const assignment of data.assignments) {
    if (assignment.scope === 'USER') {
      people.set(assignment.userId, { id: assignment.userId, person: assignment.person });
    }
  }
  const user = (id: string): ProfileUser => people.get(id) ?? { id, person: null };

  if (analysis.alignment.kind === 'withheld') {
    return {
      kind: 'withheld',
      reason: analysis.alignment.reason,
      directCount: analysis.directCount,
      clusters: analysis.clusters.map((cluster) => ({ cluster, users: cluster.userIds.map(user) })),
    };
  }

  const outcomes = analysis.alignment.outcomes;
  const counts = countOutcomes(outcomes);

  const coveredBy = new Map<string, { groupIds: readonly string[]; users: ProfileUser[] }>();
  const nearBy = new Map<
    string,
    { groupId: string | null; users: NearUser[]; attributes: string[] }
  >();
  const withheldBy = new Map<string, WithheldBucket & { users: ProfileUser[] }>();
  const noFitIds = new Set<string>();

  for (const [userId, outcome] of outcomes) {
    collect(userId, outcome);
  }

  function collect(userId: string, outcome: DirectUserOutcome): void {
    switch (outcome.kind) {
      case 'redundant': {
        const key = [...outcome.groupIds].sort().join(',');
        const set = coveredBy.get(key) ?? { groupIds: [...outcome.groupIds].sort(), users: [] };
        set.users.push(user(userId));
        coveredBy.set(key, set);
        return;
      }
      case 'near':
        for (const match of outcome.matches) {
          const key = match.groupId ?? '';
          const group = nearBy.get(key) ?? { groupId: match.groupId, users: [], attributes: [] };
          group.users.push({ user: user(userId), diff: match.diff });
          if (!group.attributes.includes(match.diff.attribute)) {
            group.attributes.push(match.diff.attribute);
          }
          nearBy.set(key, group);
        }
        return;
      case 'no-fit':
        noFitIds.add(userId);
        return;
      case 'withheld': {
        const key = `${outcome.attribute}\u0000${outcome.cause}`;
        const bucket = withheldBy.get(key) ?? {
          attribute: outcome.attribute,
          cause: outcome.cause,
          users: [],
        };
        bucket.users.push(user(userId));
        withheldBy.set(key, bucket);
        return;
      }
      case 'one-group-away':
        return;
    }
  }

  const appGroups = new Map(data.appGroups.map((group) => [group.groupId, group]));
  const fits: FitGroup[] = [...fitsByGroup(outcomes)].map(([groupId, userIds]) => {
    const values = appGroups.get(groupId)?.values;
    return {
      groupId,
      groupType: typeOf(groupId),
      users: userIds.map(user),
      sets: data.attributes.included.flatMap((attribute) => {
        const value = values?.get(attribute.name);
        return value === undefined ? [] : [[attribute.name, value] as const];
      }),
    };
  });

  const noFit = analysis.clusters
    .map((cluster) => ({
      cluster,
      users: cluster.userIds.filter((id) => noFitIds.has(id)).map(user),
    }))
    .filter((row) => row.users.length > 0);

  return {
    kind: 'asserted',
    directCount: analysis.directCount,
    covered: [...coveredBy]
      .map(([key, set]) => ({ key, ...set }))
      .sort((a, b) => bySize(a, b, a.key, b.key)),
    coveredCount: counts.redundant,
    fits: fits.sort((a, b) => bySize(a, b, a.groupId, b.groupId)),
    fitCount: counts['one-group-away'],
    near: [...nearBy.values()].sort((a, b) => bySize(a, b, a.groupId ?? '', b.groupId ?? '')),
    nearCount: counts.near,
    noFit,
    noFitCount: counts['no-fit'],
    withheld: [...withheldBy.values()].sort((a, b) => bySize(a, b, a.attribute, b.attribute)),
  };
}

/** A person's display name, else their login, else `null` (the id then shows in mono). */
export function personName(person: ScannedPerson | null): string | null {
  if (!person) return null;
  return `${person.firstName} ${person.lastName}`.trim() || person.login || null;
}
