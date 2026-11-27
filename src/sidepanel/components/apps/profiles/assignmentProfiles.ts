/**
 * @module sidepanel/components/apps/profiles/assignmentProfiles
 * @description The assignment-profile analysis: for one app, which individually
 * assigned users hold a profile a group assignment already gives them, or would
 * give them if they joined one group.
 *
 * Pure — no React, no I/O. Input is one completed scan
 * ({@link AssignmentScanData}); output is clusters, the self-check, and one
 * typed outcome per direct user.
 *
 * **The model, and the check on it.** {@link resolveGroupProfile} models how
 * Okta resolves the app profile of a user reached through several groups:
 * per attribute, the value from the highest-priority group (lowest
 * `priority`) that sets it; for an array set to *Combine values across
 * groups*, the union; where no group sets it, the user's Okta→App mapping
 * default (or absent, when unmapped). Okta documents priority and union but not
 * every corner (a blank in a higher-priority group), so the model is checked
 * against what Okta actually holds: the observed profiles of the **group-
 * assigned** users. Any disagreement withholds every group-alignment verdict
 * for the app, with the count as the reason — clusters still stand, because
 * they are read, not modelled.
 *
 * Values are **PII** — render, never log.
 */

import type { GroupType } from '@/shared/types';
import type {
  ComparableAttribute,
  MappingUncheckedCause,
} from '@/shared/appProfiles/appUserSchema';
import type {
  AssignmentScanData,
  ScannedAppGroup,
  ScannedAssignment,
} from '@/shared/appProfiles/assignmentScan';
import {
  canonicalValue,
  isCanonicalArray,
  sameValue,
  type CanonicalValue,
  type ProfileScalar,
} from '@/shared/appProfiles/profileValues';
import {
  exactClusters,
  nearClusters,
  type ExactCluster,
  type NearCluster,
} from './profileClusters';

/** What a set of groups resolves one attribute to. */
export type ResolvedCell =
  /** A group in the set sets it (or, combined, several do). */
  | { readonly kind: 'set'; readonly value: CanonicalValue }
  /** No group in the set sets it: the mapping default, or absent when unmapped. */
  | { readonly kind: 'unset' }
  /** Two groups set different values and Okta sent no priority to order them. */
  | { readonly kind: 'priority-unknown' };

/**
 * Resolve the app profile a set of assigned groups gives a user.
 *
 * @param groupIds - The assigned groups the user is (or would be) in.
 * @param appGroups - Every assigned group of the app, by id.
 * @param attributes - The compared attributes.
 * @returns One {@link ResolvedCell} per attribute. Pure.
 */
export function resolveGroupProfile(
  groupIds: readonly string[],
  appGroups: ReadonlyMap<string, ScannedAppGroup>,
  attributes: readonly ComparableAttribute[],
): Map<string, ResolvedCell> {
  const groups = groupIds
    .map((id) => appGroups.get(id))
    .filter((group): group is ScannedAppGroup => group !== undefined);
  const resolved = new Map<string, ResolvedCell>();
  for (const attribute of attributes) {
    const setters = groups.filter((group) => group.values.has(attribute.name));
    if (setters.length === 0) {
      resolved.set(attribute.name, { kind: 'unset' });
      continue;
    }
    if (attribute.union) {
      const items: ProfileScalar[] = [];
      for (const group of setters) {
        const value = group.values.get(attribute.name) ?? null;
        if (isCanonicalArray(value)) items.push(...value);
      }
      resolved.set(attribute.name, { kind: 'set', value: canonicalValue(items) });
      continue;
    }
    const distinct = setters.filter(
      (group, index) =>
        setters.findIndex((other) =>
          sameValue(
            other.values.get(attribute.name) ?? null,
            group.values.get(attribute.name) ?? null,
          ),
        ) === index,
    );
    if (distinct.length === 1) {
      resolved.set(attribute.name, {
        kind: 'set',
        value: distinct[0].values.get(attribute.name) ?? null,
      });
      continue;
    }
    // Disagreeing setters: only an ordering Okta reported can pick one.
    const ranked = setters.flatMap((group) =>
      group.priority === null ? [] : [{ group, priority: group.priority }],
    );
    if (ranked.length < setters.length) {
      resolved.set(attribute.name, { kind: 'priority-unknown' });
      continue;
    }
    ranked.sort((a, b) => a.priority - b.priority);
    if (ranked[0].priority === ranked[1].priority) {
      resolved.set(attribute.name, { kind: 'priority-unknown' });
      continue;
    }
    resolved.set(attribute.name, {
      kind: 'set',
      value: ranked[0].group.values.get(attribute.name) ?? null,
    });
  }
  return resolved;
}

/** What a group set gives where the user's value differs. */
export type GroupSide =
  | { readonly kind: 'value'; readonly value: CanonicalValue }
  /** The user's mapping default — no group in the set sets the attribute. */
  | { readonly kind: 'mapping-default' };

/** One attribute on which a user's profile and a group set's differ. */
export interface AttributeDiff {
  readonly attribute: string;
  readonly userValue: CanonicalValue;
  readonly groupValue: GroupSide;
}

/** Why one attribute could not be compared for one user. */
export type ComparisonUnknownCause = MappingUncheckedCause | 'priority-unknown';

/** One attribute's comparison. */
type Comparison =
  | { readonly kind: 'equal' }
  | { readonly kind: 'differs'; readonly diff: AttributeDiff }
  | {
      readonly kind: 'unknown';
      readonly attribute: string;
      readonly cause: ComparisonUnknownCause;
    };

function compareAttribute(
  assignment: ScannedAssignment,
  attribute: ComparableAttribute,
  cell: ResolvedCell,
): Comparison {
  const userValue = assignment.values.get(attribute.name) ?? null;
  if (cell.kind === 'priority-unknown') {
    return { kind: 'unknown', attribute: attribute.name, cause: 'priority-unknown' };
  }
  if (cell.kind === 'set') {
    return sameValue(userValue, cell.value)
      ? { kind: 'equal' }
      : {
          kind: 'differs',
          diff: {
            attribute: attribute.name,
            userValue,
            groupValue: { kind: 'value', value: cell.value },
          },
        };
  }
  const check = assignment.mapping.get(attribute.name);
  if (check && check.status !== 'unmapped') {
    if (check.status === 'follows-mapping') return { kind: 'equal' };
    if (check.status === 'unchecked') {
      return { kind: 'unknown', attribute: attribute.name, cause: check.cause };
    }
    return {
      kind: 'differs',
      diff: { attribute: attribute.name, userValue, groupValue: { kind: 'mapping-default' } },
    };
  }
  return userValue === null
    ? { kind: 'equal' }
    : {
        kind: 'differs',
        diff: { attribute: attribute.name, userValue, groupValue: { kind: 'value', value: null } },
      };
}

/** A user's profile against one group set: the differences and the unknowns. */
interface SetComparison {
  readonly diffs: readonly AttributeDiff[];
  readonly unknowns: readonly {
    readonly attribute: string;
    readonly cause: ComparisonUnknownCause;
  }[];
}

function compareToSet(
  assignment: ScannedAssignment,
  resolved: ReadonlyMap<string, ResolvedCell>,
  attributes: readonly ComparableAttribute[],
): SetComparison {
  const diffs: AttributeDiff[] = [];
  const unknowns: { attribute: string; cause: ComparisonUnknownCause }[] = [];
  for (const attribute of attributes) {
    const result = compareAttribute(
      assignment,
      attribute,
      resolved.get(attribute.name) ?? { kind: 'unset' },
    );
    if (result.kind === 'differs') diffs.push(result.diff);
    else if (result.kind === 'unknown')
      unknowns.push({ attribute: result.attribute, cause: result.cause });
  }
  return { diffs, unknowns };
}

/** The self-check's tally over the group-assigned users. */
export interface SelfCheckResult {
  /** Group-assigned users whose profile was compared on at least one attribute. */
  readonly checked: number;
  /**
   * Group-assigned users the model does not explain: a compared attribute
   * differs, or no assigned group the scan read contains them.
   */
  readonly disagreements: number;
}

/** Why group-alignment verdicts are withheld for the whole app. */
export type AlignmentWithheldReason =
  /** The model disagreed with Okta for this many group-assigned users. */
  | { readonly code: 'self-check-disagreed'; readonly disagreements: number }
  /** The app has assigned groups but no group-assigned user to check the model on. */
  | { readonly code: 'no-group-evidence' };

/** One assigned group a user would fit, with its type from the org snapshot. */
export interface GroupFit {
  readonly groupId: string;
  /** `null` when the snapshot does not hold the group. */
  readonly groupType: GroupType | null;
}

/** A group set that differs from the user's profile on exactly one attribute. */
export interface NearMatch {
  /** The group to add, or `null` for the groups the user is already in. */
  readonly groupId: string | null;
  readonly groupType: GroupType | null;
  readonly diff: AttributeDiff;
}

/**
 * Where one directly assigned user stands.
 *
 * - `redundant` — already in assigned groups that resolve to exactly their
 *   profile: converting the assignment changes nothing.
 * - `one-group-away` — joining any one of `fits` would resolve to exactly it.
 * - `near` — no exact fit; each match differs on one attribute.
 * - `no-fit` — nothing within one attribute.
 * - `withheld` — an attribute that decides it could not be compared.
 */
export type DirectUserOutcome =
  | { readonly kind: 'redundant'; readonly groupIds: readonly string[] }
  | { readonly kind: 'one-group-away'; readonly fits: readonly GroupFit[] }
  | { readonly kind: 'near'; readonly matches: readonly NearMatch[] }
  | { readonly kind: 'no-fit' }
  | {
      readonly kind: 'withheld';
      readonly attribute: string;
      readonly cause: ComparisonUnknownCause;
    };

/** Group-alignment verdicts for the app: asserted per user, or withheld whole. */
export type AlignmentResult =
  | { readonly kind: 'asserted'; readonly outcomes: ReadonlyMap<string, DirectUserOutcome> }
  | { readonly kind: 'withheld'; readonly reason: AlignmentWithheldReason };

/** Over the direct users, how one mapped attribute's values stand against the mapping. */
export interface MappingSplit {
  readonly attribute: string;
  readonly followsMapping: number;
  readonly differsFromMapping: number;
  /** Values no mapping applies to (the user's type maps nothing here). */
  readonly unmapped: number;
  readonly unchecked: number;
}

/** {@link analyzeAssignmentProfiles}' answer. */
export interface AssignmentProfileAnalysis {
  readonly directCount: number;
  readonly groupScopedCount: number;
  readonly clusters: readonly ExactCluster[];
  readonly nearClusters: readonly NearCluster[];
  readonly mappingSplit: readonly MappingSplit[];
  readonly selfCheck: SelfCheckResult;
  readonly alignment: AlignmentResult;
}

/** Inputs beyond the scan. */
export interface AnalyzeOptions {
  /** Group types from the org snapshot (`OKTA_GROUP` / `APP_GROUP` / `BUILT_IN`). */
  readonly groupTypes?: ReadonlyMap<string, GroupType>;
}

/** Each user's assigned groups, from the membership walks. */
function groupsByUser(memberships: ReadonlyMap<string, readonly string[]>): Map<string, string[]> {
  const byUser = new Map<string, string[]>();
  for (const [groupId, userIds] of memberships) {
    for (const userId of userIds) {
      const held = byUser.get(userId);
      if (held) held.push(groupId);
      else byUser.set(userId, [groupId]);
    }
  }
  for (const held of byUser.values()) held.sort();
  return byUser;
}

/**
 * Check the resolution model against the group-assigned users Okta reports.
 *
 * @returns The tally; see {@link SelfCheckResult}.
 */
export function selfCheck(
  groupScoped: readonly ScannedAssignment[],
  userGroups: ReadonlyMap<string, readonly string[]>,
  resolve: (groupIds: readonly string[]) => ReadonlyMap<string, ResolvedCell>,
  attributes: readonly ComparableAttribute[],
): SelfCheckResult {
  let checked = 0;
  let disagreements = 0;
  for (const assignment of groupScoped) {
    const groups = userGroups.get(assignment.userId) ?? [];
    if (groups.length === 0) {
      disagreements += 1;
      continue;
    }
    const { diffs, unknowns } = compareToSet(assignment, resolve(groups), attributes);
    if (diffs.length > 0) disagreements += 1;
    else if (unknowns.length < attributes.length) checked += 1;
  }
  return { checked, disagreements };
}

function outcomeFor(
  assignment: ScannedAssignment,
  current: readonly string[],
  candidates: readonly string[],
  resolve: (groupIds: readonly string[]) => ReadonlyMap<string, ResolvedCell>,
  attributes: readonly ComparableAttribute[],
  typeOf: (groupId: string) => GroupType | null,
): DirectUserOutcome {
  const nears: NearMatch[] = [];
  let firstUnknown: SetComparison['unknowns'][number] | null = null;

  if (current.length > 0) {
    const here = compareToSet(assignment, resolve(current), attributes);
    if (here.diffs.length === 0 && here.unknowns.length === 0) {
      return { kind: 'redundant', groupIds: current };
    }
    if (here.diffs.length === 0) {
      const unknown = here.unknowns[0];
      return { kind: 'withheld', attribute: unknown.attribute, cause: unknown.cause };
    }
    if (here.diffs.length === 1 && here.unknowns.length === 0) {
      nears.push({ groupId: null, groupType: null, diff: here.diffs[0] });
    }
  }

  const fits: GroupFit[] = [];
  const held = new Set(current);
  for (const groupId of candidates) {
    if (held.has(groupId)) continue;
    const result = compareToSet(assignment, resolve([...current, groupId]), attributes);
    if (result.diffs.length === 0 && result.unknowns.length === 0) {
      fits.push({ groupId, groupType: typeOf(groupId) });
    } else if (result.diffs.length === 0) {
      firstUnknown ??= result.unknowns[0];
    } else if (result.diffs.length === 1 && result.unknowns.length === 0) {
      nears.push({ groupId, groupType: typeOf(groupId), diff: result.diffs[0] });
    }
  }

  if (fits.length > 0) return { kind: 'one-group-away', fits };
  if (firstUnknown) {
    return { kind: 'withheld', attribute: firstUnknown.attribute, cause: firstUnknown.cause };
  }
  if (nears.length > 0) return { kind: 'near', matches: nears };
  return { kind: 'no-fit' };
}

function splitMappings(
  direct: readonly ScannedAssignment[],
  attributes: readonly ComparableAttribute[],
): MappingSplit[] {
  return attributes
    .filter((attribute) => attribute.mapping !== null)
    .map((attribute) => {
      const split = { followsMapping: 0, differsFromMapping: 0, unmapped: 0, unchecked: 0 };
      for (const assignment of direct) {
        const check = assignment.mapping.get(attribute.name);
        if (!check || check.status === 'unmapped') split.unmapped += 1;
        else if (check.status === 'follows-mapping') split.followsMapping += 1;
        else if (check.status === 'differs-from-mapping') split.differsFromMapping += 1;
        else split.unchecked += 1;
      }
      return { attribute: attribute.name, ...split };
    });
}

/**
 * Analyse one completed scan.
 *
 * @param data - The scan; a partial scan must never reach here — a fit claim
 * needs every membership read.
 * @param options - See {@link AnalyzeOptions}.
 * @returns Clusters (always), the self-check, and the alignment verdicts.
 */
export function analyzeAssignmentProfiles(
  data: AssignmentScanData,
  options: AnalyzeOptions = {},
): AssignmentProfileAnalysis {
  const attributes = data.attributes.included;
  const direct = data.assignments.filter((assignment) => assignment.scope === 'USER');
  const groupScoped = data.assignments.filter((assignment) => assignment.scope === 'GROUP');
  const clusters = exactClusters(direct, attributes);

  const appGroups = new Map(data.appGroups.map((group) => [group.groupId, group]));
  const memo = new Map<string, ReadonlyMap<string, ResolvedCell>>();
  const resolve = (groupIds: readonly string[]) => {
    const key = [...groupIds].sort().join('\u0000');
    let resolved = memo.get(key);
    if (!resolved) {
      resolved = resolveGroupProfile(groupIds, appGroups, attributes);
      memo.set(key, resolved);
    }
    return resolved;
  };

  const userGroups = groupsByUser(data.memberships);
  const check = selfCheck(groupScoped, userGroups, resolve, attributes);

  let alignment: AlignmentResult;
  if (check.disagreements > 0) {
    alignment = {
      kind: 'withheld',
      reason: { code: 'self-check-disagreed', disagreements: check.disagreements },
    };
  } else if (data.appGroups.length > 0 && check.checked === 0) {
    alignment = { kind: 'withheld', reason: { code: 'no-group-evidence' } };
  } else {
    const candidates = data.appGroups.map((group) => group.groupId).sort();
    const typeOf = (groupId: string) => options.groupTypes?.get(groupId) ?? null;
    const outcomes = new Map<string, DirectUserOutcome>();
    for (const assignment of direct) {
      outcomes.set(
        assignment.userId,
        outcomeFor(
          assignment,
          userGroups.get(assignment.userId) ?? [],
          candidates,
          resolve,
          attributes,
          typeOf,
        ),
      );
    }
    alignment = { kind: 'asserted', outcomes };
  }

  return {
    directCount: direct.length,
    groupScopedCount: groupScoped.length,
    clusters,
    nearClusters: nearClusters(clusters, attributes),
    mappingSplit: splitMappings(direct, attributes),
    selfCheck: check,
    alignment,
  };
}

/**
 * The users each group fits exactly — the *One group away* section, one entry
 * per fitting group. A user who fits two groups is under both.
 */
export function fitsByGroup(
  outcomes: ReadonlyMap<string, DirectUserOutcome>,
): Map<string, string[]> {
  const byGroup = new Map<string, string[]>();
  for (const [userId, outcome] of outcomes) {
    if (outcome.kind !== 'one-group-away') continue;
    for (const fit of outcome.fits) {
      const users = byGroup.get(fit.groupId);
      if (users) users.push(userId);
      else byGroup.set(fit.groupId, [userId]);
    }
  }
  return byGroup;
}

/** How many direct users land in each outcome kind. */
export function countOutcomes(
  outcomes: ReadonlyMap<string, DirectUserOutcome>,
): Record<DirectUserOutcome['kind'], number> {
  const counts = { redundant: 0, 'one-group-away': 0, near: 0, 'no-fit': 0, withheld: 0 };
  for (const outcome of outcomes.values()) counts[outcome.kind] += 1;
  return counts;
}
