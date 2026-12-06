/**
 * @module sidepanel/components/users/appSourceSummary
 * @description Pure derivation of the Apps pane: one display model per app row, and the pane's
 * summary line.
 *
 * @remarks
 * - Okta reports one scope per app-user and prefers `'USER'` when a user is both directly
 *   assigned and in an assigned group. So `scope: 'USER'` means "there is a direct assignment",
 *   never "direct only", and a row carrying `scope: 'USER'` and a `grantGroupId` states both
 *   facts.
 * - An absent `grantGroupId` is "Okta named no group", never "assigned directly" and never "no
 *   group path exists".
 * - The state labels and caveat prose are owned by
 *   {@link sidepanel/components/users/comparison/AppScopeIndicator} and reused verbatim.
 *   `appSourceSummary.test.ts` renders the real indicator and asserts the strings still match.
 */
import { membershipSourceLine, sourceLineLabel } from '../../../shared/membership/sourceLine';
import type { GroupMembership } from '../../../shared/types';
import type { AppAssignmentScope } from '../../../shared/schemas/okta';
import type { UserAppAssignment } from '../../hooks/useOktaApi/userOperations';
import type { AppScopeIndicatorState } from './comparison/AppScopeIndicator';
import type { BadgeVariant } from '../shared';

/**
 * The three states this pane can be in for one app, a strict subset of
 * {@link AppScopeIndicatorState}, since `'notCompared'` is comparison-only.
 */
export type AppSourceState = Extract<AppScopeIndicatorState, AppAssignmentScope | 'unknown'>;

/** The filter buckets the pane's pills toggle, one per {@link AppSourceState}. */
export type AppSourceBucket = 'direct' | 'viaGroup' | 'unknown';

/** Per-bucket totals across every row, including the buckets that are zero. */
export type AppSourceCounts = Record<AppSourceBucket, number>;

/** An app a group grants, named and openable. */
export interface GrantedApp {
  /** Okta app id. */
  id: string;
  /** Display label. */
  name: string;
}

/**
 * Group id → the apps this user gets **through** that group, with their ids so
 * a reader can open them. Only rows whose granting group is known appear.
 */
export type AppsByGroupId = Record<string, GrantedApp[]>;

/**
 * Per-state label, caveat, badge treatment and bucket.
 *
 * `label` and `caveat` are copied verbatim from `AppScopeIndicator`'s
 * module-private `stateStyles`; a test renders the real indicator and compares, so
 * the copies cannot drift. The badge treatment is this pane's own: the two answers
 * Okta gave are colour-separated from the non-answer, and never only by colour.
 */
export const APP_SOURCE_COPY: Record<
  AppSourceState,
  { label: string; caveat: string; variant: BadgeVariant; bucket: AppSourceBucket }
> = {
  USER: {
    label: 'Direct',
    caveat:
      'Okta reports a direct assignment to this app for this user. A group may grant the same app as well — Okta reports only one source per app, so this does not rule out a group path.',
    variant: 'success',
    bucket: 'direct',
  },
  GROUP: {
    label: 'Via group',
    caveat:
      'Okta reports this assignment as coming from a group rather than from a direct assignment. Which group is named only where Okta identified it; this never guesses.',
    variant: 'primary',
    bucket: 'viaGroup',
  },
  unknown: {
    label: 'Source unknown',
    caveat:
      'Okta reported no assignment source for this app, so the source is unknown — this is not a way of saying "via group", and not a way of saying "direct".',
    variant: 'warning',
    bucket: 'unknown',
  },
};

/**
 * Apps whose assignment is itself administrative access. An **exact,
 * normalized-label allow-list**, never a substring heuristic: a wrongly marked app
 * manufactures a finding, while an unmarked one merely reads as ordinary. Growing
 * this list is adding a line to it.
 */
const PRIVILEGED_APP_LABELS: ReadonlySet<string> = new Set([
  'okta admin console',
  'aws account federation',
  'google cloud platform',
  'microsoft azure',
]);

/**
 * Whether an app grants administrative or infrastructure access.
 *
 * @returns `true` only for an exact (case- and whitespace-insensitive) match in
 * {@link PRIVILEGED_APP_LABELS}.
 */
export function isPrivilegedApp(label: string): boolean {
  return PRIVILEGED_APP_LABELS.has(label.trim().toLowerCase());
}

/** One app row's whole rendered model. Every field is derived; none is fetched. */
export interface AppSourceRow {
  /** Okta app id: the row key, and the target of the "Open in Okta" link. */
  id: string;
  /** Display label, as `getUserApps` resolved it (label → name → id). */
  label: string;
  /**
   * The app's Okta `name`, the app type key, distinct from {@link label}.
   * The Admin Console route is `/admin/app/{name}/instance/{id}`, so absent
   * here means the row's "Open in Okta" link is withheld, not broken.
   */
  name?: string;
  /** Which of the three things this row can say about its source. */
  state: AppSourceState;
  /** The filter bucket this row falls in, one per {@link AppSourceState}. */
  bucket: AppSourceBucket;
  /** Badge text: `Direct`, `Via group` or `Source unknown`. */
  badgeLabel: string;
  /** Badge treatment for {@link badgeLabel}. */
  badgeVariant: BadgeVariant;
  /**
   * The full caveat for this state, verbatim from `AppScopeIndicator`. Rides on
   * the badge's `title` and is spelled out in full inside the disclosure.
   */
  caveat: string;
  /**
   * The row's second line. `Through {group}` when the granting group is known;
   * otherwise {@link caveat}, the honest non-answer, not a blank.
   */
  sourceLine: string;
  /**
   * `true` when {@link sourceLine} names the granting group, `false` when it is
   * the non-answer. The pane renders the second case in italic so a stated
   * absence never reads as a stated fact.
   */
  sourceKnown: boolean;
  /** `true` for an admin-console / infrastructure app. See {@link isPrivilegedApp}. */
  isPrivileged: boolean;
  /**
   * Id of the group Okta credited for this assignment, when one is known, from
   * the zero-cost `expand=user/{id}` embed, or from the explicit fallback walk.
   * Absent means **unknown**, never "none".
   */
  grantGroupId?: string;
  /**
   * The granting group's name, when the user's memberships contain it. Falls back
   * to the group id rather than dropping a source that is genuinely known.
   */
  grantGroupName?: string;
  /**
   * How the *granting group* was itself granted, in
   * {@link module:shared/membership/sourceLine}'s vocabulary. Present only when
   * that group is among the user's memberships, since the membership carries the
   * classification.
   */
  grantGroupSourceLine?: string;
  /**
   * Lowercased app label plus granting-group name, pre-joined for the pane's
   * filter. Kept on the row so filtering never rebuilds a haystack per keystroke.
   */
  filterText: string;
}

/** What {@link summarizeAppSources} returns: the rows, the totals, and the line above them. */
export interface AppSourceSummary {
  /** One model per assignment, in the order `getUserApps` returned them. */
  rows: AppSourceRow[];
  /** Totals per bucket, including zeros, the raw material for {@link summary}. */
  counts: AppSourceCounts;
  /** `"{n} direct · {n} via group · {n} unknown source"`; `''` when there are no rows. */
  summary: string;
}

/** Bucket order and wording for the summary line. */
const SUMMARY_TERMS: ReadonlyArray<readonly [AppSourceBucket, string]> = [
  ['direct', 'direct'],
  ['viaGroup', 'via group'],
  ['unknown', 'unknown source'],
];

/**
 * The pane's one-line accounting of where this user's apps come from. A zero term
 * is omitted; a non-zero bucket is never dropped.
 *
 * @returns The joined line, or `''` when every bucket is zero.
 */
export function appSourceSummaryLine(counts: AppSourceCounts): string {
  return SUMMARY_TERMS.filter(([bucket]) => counts[bucket] > 0)
    .map(([bucket, word]) => `${counts[bucket]} ${word}`)
    .join(' · ');
}

/** Derive one row's display model. */
function toRow(app: UserAppAssignment, byGroupId: Map<string, GroupMembership>): AppSourceRow {
  // `scope ?? 'unknown'`: a missing scope is its own state and must never be
  // collapsed into 'GROUP' (AppScopeIndicator's own contract).
  const state: AppSourceState = app.scope ?? 'unknown';
  const copy = APP_SOURCE_COPY[state];

  const membership = app.grantGroupId ? byGroupId.get(app.grantGroupId) : undefined;
  // Falls back to the id: dropping the source for want of a display name would
  // turn a known answer back into "unknown".
  const grantGroupName = app.grantGroupId
    ? (membership?.group.profile.name ?? app.grantGroupId)
    : undefined;

  const sourceKnown = grantGroupName !== undefined;

  return {
    id: app.id,
    label: app.label,
    name: app.name,
    state,
    bucket: copy.bucket,
    badgeLabel: copy.label,
    badgeVariant: copy.variant,
    caveat: copy.caveat,
    // A 'USER'-scope row with a known group legitimately shows both.
    sourceLine: sourceKnown ? `Through ${grantGroupName}` : copy.caveat,
    sourceKnown,
    isPrivileged: isPrivilegedApp(app.label),
    grantGroupId: app.grantGroupId,
    grantGroupName,
    grantGroupSourceLine: membership
      ? sourceLineLabel(membershipSourceLine(membership))
      : undefined,
    filterText: `${app.label} ${grantGroupName ?? ''}`.toLowerCase(),
  };
}

/**
 * Derive the whole Apps pane from one user's assignments and memberships.
 *
 * @param apps - Assignments from `getUserApps`, with `grantGroupId` already
 * filled in wherever it is known (embed first, explicit fallback second).
 * @param memberships - Used only to *name* a group Okta already credited and to
 * explain how that group was itself granted; never to guess an unreported source.
 */
export function summarizeAppSources(
  apps: UserAppAssignment[],
  memberships: GroupMembership[],
): AppSourceSummary {
  const byGroupId = new Map(memberships.map((m) => [m.group.id, m]));
  const rows = apps.map((app) => toRow(app, byGroupId));

  const counts: AppSourceCounts = { direct: 0, viaGroup: 0, unknown: 0 };
  for (const row of rows) counts[row.bucket] += 1;

  return { rows, counts, summary: appSourceSummaryLine(counts) };
}

/**
 * Invert the rows into "which apps does this group grant this user?", the source
 * for the Groups pane's `Also grants:` line, so both panes read the same evidence.
 * A row with no known granting group contributes nothing.
 *
 * @returns Group id → apps (id and label), in row order.
 */
export function indexAppsByGroup(rows: AppSourceRow[]): AppsByGroupId {
  const index: AppsByGroupId = {};
  for (const row of rows) {
    if (!row.grantGroupId) continue;
    (index[row.grantGroupId] ??= []).push({ id: row.id, name: row.label });
  }
  return index;
}
