/**
 * @module sidepanel/components/apps/profiles/profileClusters
 * @description Group an app's direct assignments by configuration: **exact** clusters (every
 * compared attribute equal) and **near** clusters (exact clusters that differ on one attribute
 * only).
 *
 * @remarks
 * - A mapped attribute whose value follows the user's mapping clusters as "follows the
 *   mapping", not as its value: two users whose `email` is each their own mapped email hold the
 *   same configuration. Any other mapped value (differs, or unchecked) clusters by the value
 *   itself.
 * - Pure: no React, no I/O. Values are PII: render, never log.
 */

import type { ComparableAttribute } from '@/shared/appProfiles/appUserSchema';
import type { ScannedAssignment } from '@/shared/appProfiles/assignmentScan';
import { valueKey, type CanonicalValue } from '@/shared/appProfiles/profileValues';

/** One attribute's place in a configuration. */
export type ClusterCell =
  | { readonly kind: 'value'; readonly value: CanonicalValue }
  /** The value is whatever the user's Okta→App mapping yields for them. */
  | { readonly kind: 'follows-mapping' };

/** Users whose compared attributes are all equal. */
export interface ExactCluster {
  /** Canonical {@link signature}, stable across scans of the same data. */
  readonly signature: string;
  /** The shared configuration, per compared attribute. */
  readonly cells: ReadonlyMap<string, ClusterCell>;
  /** The users, in scan order. */
  readonly userIds: readonly string[];
}

/** Exact clusters that agree on every compared attribute but one. */
export interface NearCluster {
  /** The one attribute they differ on. */
  readonly attribute: string;
  /** Each member cluster's signature and its value of {@link attribute}. Two or more. */
  readonly members: readonly { readonly signature: string; readonly cell: ClusterCell }[];
}

/** One assignment's cell for one attribute. */
export function clusterCell(assignment: ScannedAssignment, attribute: string): ClusterCell {
  if (assignment.mapping.get(attribute)?.status === 'follows-mapping') {
    return { kind: 'follows-mapping' };
  }
  return { kind: 'value', value: assignment.values.get(attribute) ?? null };
}

function cellKey(cell: ClusterCell): string {
  return cell.kind === 'follows-mapping' ? '<mapping>' : valueKey(cell.value);
}

function sortedNames(attributes: readonly ComparableAttribute[]): string[] {
  return attributes.map((attribute) => attribute.name).sort();
}

/**
 * The canonical signature of one assignment's configuration: attribute names
 * sorted, arrays compared as sets, absent distinct from empty.
 *
 * @param assignment - The reduced assignment.
 * @param attributes - The compared attributes.
 */
export function signature(
  assignment: ScannedAssignment,
  attributes: readonly ComparableAttribute[],
): string {
  return JSON.stringify(
    sortedNames(attributes).map((name) => [name, cellKey(clusterCell(assignment, name))]),
  );
}

/**
 * Cluster assignments by exact configuration.
 *
 * @returns Clusters, largest first; ties by signature, so the order is stable.
 */
export function exactClusters(
  assignments: readonly ScannedAssignment[],
  attributes: readonly ComparableAttribute[],
): ExactCluster[] {
  const bySignature = new Map<string, { cells: Map<string, ClusterCell>; userIds: string[] }>();
  for (const assignment of assignments) {
    const key = signature(assignment, attributes);
    let cluster = bySignature.get(key);
    if (!cluster) {
      const cells = new Map<string, ClusterCell>();
      for (const name of sortedNames(attributes)) cells.set(name, clusterCell(assignment, name));
      cluster = { cells, userIds: [] };
      bySignature.set(key, cluster);
    }
    cluster.userIds.push(assignment.userId);
  }
  return [...bySignature.entries()]
    .map(([key, cluster]) => ({ signature: key, cells: cluster.cells, userIds: cluster.userIds }))
    .sort(
      (a, b) =>
        b.userIds.length - a.userIds.length ||
        (a.signature < b.signature ? -1 : a.signature > b.signature ? 1 : 0),
    );
}

/**
 * Near clusters: for each attribute, the exact clusters equal on every other
 * attribute. Linear in clusters × attributes, never a pairwise scan.
 */
export function nearClusters(
  clusters: readonly ExactCluster[],
  attributes: readonly ComparableAttribute[],
): NearCluster[] {
  const names = sortedNames(attributes);
  if (names.length < 2) return [];
  const near: NearCluster[] = [];
  for (const attribute of names) {
    const buckets = new Map<string, ExactCluster[]>();
    for (const cluster of clusters) {
      const rest = JSON.stringify(
        names
          .filter((name) => name !== attribute)
          .map((name) => [
            name,
            cellKey(cluster.cells.get(name) ?? { kind: 'value', value: null }),
          ]),
      );
      const bucket = buckets.get(rest);
      if (bucket) bucket.push(cluster);
      else buckets.set(rest, [cluster]);
    }
    for (const bucket of buckets.values()) {
      if (bucket.length < 2) continue;
      near.push({
        attribute,
        members: bucket.map((cluster) => ({
          signature: cluster.signature,
          cell: cluster.cells.get(attribute) ?? { kind: 'value', value: null },
        })),
      });
    }
  }
  return near;
}
