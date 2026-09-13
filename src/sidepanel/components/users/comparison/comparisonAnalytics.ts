/**
 * @module sidepanel/components/users/comparison/comparisonAnalytics
 * @description Pure helpers for the user comparison: Jaccard similarity, group/app bucketing, and similarity color.
 *
 * No React and no I/O — safe to unit-test in isolation and reused across the
 * comparison subcomponents and `useUserComparison`.
 */
import type { GroupMembership } from '../../../../shared/types';
import type { AppAssignmentScope } from '../../../../shared/schemas/okta';

/** An app assignment reduced to the fields the comparison UI needs. */
export interface AppEntry {
  id: string;
  label: string;
  /**
   * How Okta reports this assignment, when it reported one at all.
   *
   * `'USER'` means a direct assignment exists — not that no group path also does,
   * since Okta returns one scope per app-user. Label it "Direct", never "Direct
   * only".
   *
   * `undefined` is unknown, not "no direct assignment": the row arrived without a
   * usable embed. Bucketing ignores it.
   */
  scope?: AppAssignmentScope;
}

/** Identifier for the four comparison tabs. */
export type TabKey = 'overview' | 'groups' | 'apps' | 'attributes';

/**
 * A single row in a diff bucket (group or app). Everything past `id`/`label` is
 * optional because `ComparisonDiffTab` serves both the Groups and Apps tabs.
 */
export interface DiffItem {
  id: string;
  label: string;
  /**
   * **Groups tab only** — the membership this row was built from, carried whole
   * so the UI can state *why* the user is in the group. `undefined` on app rows.
   *
   * Read `attribution` through `shared/utils/membershipAnalysis`
   * (`attributionNamesRules`, `isDeducedAttribution`); never re-derive its meaning.
   */
  membership?: GroupMembership;
}

/**
 * One row of the parity list: a group or app, and which of the two users holds it.
 * The union of both users' items, so the row itself is the comparison.
 *
 * `inContext` and `inCompared` are never both `false`.
 */
export interface ParityRow {
  /** Group or app id. */
  readonly id: string;
  /** Display label. **Untrusted** — render escaped, never log. */
  readonly label: string;
  /** Whether the context user (the baseline) holds it. */
  readonly inContext: boolean;
  /** Whether the compared user holds it. */
  readonly inCompared: boolean;
  /**
   * **Groups only** — the membership behind the row, from whichever side holds
   * it. On a shared row this is one user's provenance, not a claim about both
   * (see {@link GroupBuckets}). `undefined` on app rows.
   */
  readonly membership?: GroupMembership;
}

/** Order the parity list: differences first, then A–Z within each part. */
const byDifferenceThenName = (a: ParityRow, b: ParityRow): number => {
  const differs = (row: ParityRow) => (row.inContext !== row.inCompared ? 0 : 1);
  return differs(a) - differs(b) || a.label.localeCompare(b.label);
};

/**
 * Project the group buckets into one parity list. Derived from
 * {@link GroupBuckets} rather than re-splitting, so this and the Overview tab
 * cannot disagree about what "shared" means.
 *
 * @returns One row per group either user holds, differences first then A–Z.
 */
export const groupParityRows = (buckets: GroupBuckets): ParityRow[] =>
  [
    ...buckets.onlyCompared.map((m) => parityRowOf(m, false, true)),
    ...buckets.shared.map((m) => parityRowOf(m, true, true)),
    ...buckets.onlyContext.map((m) => parityRowOf(m, true, false)),
  ].sort(byDifferenceThenName);

/** One membership as a parity row. */
const parityRowOf = (
  membership: GroupMembership,
  inContext: boolean,
  inCompared: boolean,
): ParityRow => ({
  id: membership.group.id,
  label: membership.group.profile.name,
  inContext,
  inCompared,
  membership,
});

/**
 * Project the app buckets into one parity list.
 *
 * @returns One row per app either user is assigned, differences first then A–Z.
 */
export const appParityRows = (buckets: AppBuckets): ParityRow[] =>
  [
    ...buckets.onlyCompared.map((a) => appRowOf(a, false, true)),
    ...buckets.shared.map((a) => appRowOf(a, true, true)),
    ...buckets.onlyContext.map((a) => appRowOf(a, true, false)),
  ].sort(byDifferenceThenName);

/** One app entry as a parity row. */
const appRowOf = (app: AppEntry, inContext: boolean, inCompared: boolean): ParityRow => ({
  id: app.id,
  label: app.label,
  inContext,
  inCompared,
});

/**
 * Jaccard overlap as a whole-percent (0–100).
 *
 * CHARACTERIZED CONTRACT: an empty union scores 0, not 100 — two users with
 * identical groups and zero apps each score 50% overall, not 100%. Do not
 * "fix" the empty-union case; it is relied on by the hero Match %.
 *
 * @param sharedCount - Size of the intersection (items both users have).
 * @param unionCount - Size of the union (distinct items across both users).
 * @returns The overlap rounded to a whole percent, or 0 when the union is empty.
 */
export const jaccard = (sharedCount: number, unionCount: number): number =>
  unionCount === 0 ? 0 : Math.round((sharedCount / unionCount) * 100);

/**
 * Group memberships split into onlyCompared / shared / onlyContext buckets.
 *
 * Buckets hold whole {@link GroupMembership}s, not bare groups, because the
 * membership is what carries *why* (`membershipType`, `rules`, `attribution`).
 *
 * A `shared` entry is the **compared** user's membership, except for a
 * context-only group optimistically copied onto the compared user. Its
 * provenance is therefore one user's, not a claim about both.
 */
export interface GroupBuckets {
  /** Memberships the compared user has that the context user does not. */
  onlyCompared: GroupMembership[];
  /** Memberships both users share (including optimistically added ones). */
  shared: GroupMembership[];
  /** Memberships the context user has that the compared user does not. */
  onlyContext: GroupMembership[];
}

/**
 * Split the two users' group memberships into onlyCompared / shared / onlyContext.
 * Optimistic re-bucketing runs in both directions before the parent's refresh lands.
 *
 * @param addedToContextIds - Group ids optimistically added to the context user this session; treated as shared.
 * @param addedToComparedIds - Group ids optimistically added to the compared user this session; treated as shared.
 */
export const bucketGroups = (
  contextGroups: GroupMembership[],
  comparedGroups: GroupMembership[],
  addedToContextIds: Set<string>,
  addedToComparedIds: Set<string> = new Set(),
): GroupBuckets => {
  const contextGroupIds = new Set(contextGroups.map((m) => m.group.id));
  const comparedGroupIds = new Set(comparedGroups.map((m) => m.group.id));

  // Push the membership, never `m.group`: only the membership answers "granted how".
  const onlyCompared: GroupMembership[] = [];
  const shared: GroupMembership[] = [];
  for (const m of comparedGroups) {
    if (contextGroupIds.has(m.group.id) || addedToContextIds.has(m.group.id)) {
      shared.push(m);
    } else {
      onlyCompared.push(m);
    }
  }

  // Context-side pass: groups already on both users were counted as shared above
  // (skip them here to avoid a double-count); a context-only group optimistically
  // added to the compared user becomes shared, everything else stays onlyContext.
  const onlyContext: GroupMembership[] = [];
  for (const m of contextGroups) {
    if (comparedGroupIds.has(m.group.id)) continue;
    if (addedToComparedIds.has(m.group.id)) shared.push(m);
    else onlyContext.push(m);
  }

  return { onlyCompared, shared, onlyContext };
};

/**
 * Project one bucketed membership into the {@link DiffItem} row model that
 * `ComparisonDiffTab` renders. The membership rides along whole rather than
 * being flattened, so a provenance line can reach anything it needs.
 */
export const groupDiffItem = (membership: GroupMembership): DiffItem => ({
  id: membership.group.id,
  label: membership.group.profile.name,
  membership,
});

/** App assignments split into onlyCompared / shared / onlyContext buckets. */
export interface AppBuckets {
  /** Apps the compared user has that the context user does not. */
  onlyCompared: AppEntry[];
  /** Apps both users share. */
  shared: AppEntry[];
  /** Apps the context user has that the compared user does not. */
  onlyContext: AppEntry[];
}

/**
 * Split the two users' app assignments into onlyCompared / shared / onlyContext.
 * Not symmetric with {@link bucketGroups}: there are no added ids, and `shared`
 * is derived from `comparedApps` only.
 *
 * Bucketing is by `id` alone; {@link AppEntry.scope} is carried through untouched
 * and never affects a bucket. A shared entry's `scope` is therefore the
 * **compared** user's — the context user may hold the app by a different path.
 */
export const bucketApps = (contextApps: AppEntry[], comparedApps: AppEntry[]): AppBuckets => {
  const contextAppIds = new Set(contextApps.map((a) => a.id));
  const comparedAppIds = new Set(comparedApps.map((a) => a.id));

  const onlyCompared = comparedApps.filter((a) => !contextAppIds.has(a.id));
  const shared = comparedApps.filter((a) => contextAppIds.has(a.id));
  const onlyContext = contextApps.filter((a) => !comparedAppIds.has(a.id));

  return { onlyCompared, shared, onlyContext };
};

/**
 * Map a similarity percentage to an Odyssey token color (never raw hex): success
 * ≥75, primary ≥40, warning ≥15, else neutral.
 *
 * @param pct - Similarity as a whole percent (0–100).
 * @returns A `var(--color-…)` CSS custom-property reference.
 */
export const similarityColor = (pct: number): string => {
  if (pct >= 75) return 'var(--color-success-text)';
  if (pct >= 40) return 'var(--color-primary-text)';
  if (pct >= 15) return 'var(--color-warning-text)';
  return 'var(--color-neutral-700)';
};
