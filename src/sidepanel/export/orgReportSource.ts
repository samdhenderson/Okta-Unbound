/**
 * @module sidepanel/export/orgReportSource
 * @description The snapshot join behind Home's reports, as an export row source.
 *
 * An export from here costs zero requests: nothing in this module fetches, syncs,
 * or tops up — it is handed an
 * {@link module:sidepanel/export/snapshot.OrgSnapshotView}, which exposes no
 * `sync`. The joins are
 * {@link module:sidepanel/components/groups/ruleOrphans}'s, uncapped, and the
 * publish verdict is
 * {@link module:sidepanel/components/home/homeReports.resolveReportCount} — the
 * same function Home calls. A report whose gate was not read yields no rows.
 *
 * Snapshot rows are cached Okta responses from plaintext IndexedDB, so the join
 * re-validates them in memory with `parseOktaList`, dropping and counting
 * malformed rows. Tenant-authored names reach the CSV only through `escapeCSV`
 * and never reach the logger. The caveat and the completeness note ride on every
 * row rather than a `#`-prefixed preamble, which is not RFC 4180 and is the
 * first thing lost when the file is sorted or pasted into a ticket.
 */

import { z } from 'zod';
import { parseOktaList } from '@/shared/schemas/okta';
import { splitShardedId } from '@/shared/snapshot/types';
import { formatDateShort } from '@/shared/utils/dateFormat';
import {
  appNamesByGroup,
  dormantAccessCaveat,
  dormantAnchorNote,
  findCleanupCandidates,
  findDormantAccess,
  findUnmaintainedAppAccess,
  groupIdsFilledByRules,
  resolveDormantAnchor,
  APP_ACCESS_CAVEAT,
  CLEANUP_CAVEAT,
  DORMANT_ACCESS_CAVEAT_UNANCHORED,
  type GroupFinding,
  type OrphanCandidateGroup,
} from '@/sidepanel/components/groups/ruleOrphans';
import { resolveReportCount } from '@/sidepanel/components/home/homeReports';
import type { CountResolution, NamedSource } from '@/sidepanel/components/home/orgFigures';
import { collectionSource, type OrgSnapshotView } from './snapshot';
import type { SnapshotRows } from './types';

/**
 * One exported finding.
 *
 * `caveat` and `completeness` are load-bearing cells, not decoration: without
 * them the file reads as a delete list the moment it lands in a spreadsheet.
 */
export const reportRowSchema = z.object({
  /** Okta group id — the deep-link target. */
  groupId: z.string(),
  /** Group name, exactly as Home names it. Tenant data; escaped on the way out. */
  groupName: z.string(),
  /** The one-line explanation Home shows under the name. */
  finding: z.string(),
  /** What this report cannot see. Constant across rows. */
  caveat: z.string(),
  /** The resolution's completeness note, or `''` when the answer is complete. */
  completeness: z.string(),
});

/** A single exported finding row. */
export type ReportRow = z.infer<typeof reportRowSchema>;

/**
 * The `columnCatalog` id of the completeness column. Named once so the id the
 * engine force-appends on a `partial` resolution cannot drift from the catalog's.
 */
export const COMPLETENESS_COLUMN_ID = 'completeness';

/**
 * Only the fields these joins read, validated; everything else passes through.
 *
 * Optional fields are `.nullish().catch(undefined)` because a failing row is
 * dropped — an unexpected `null` on a defensively read field would otherwise
 * cost the report a whole group.
 */
const snapshotGroupSchema = z
  .object({
    id: z.string(),
    type: z.string().nullish().catch(undefined),
    profile: z
      .object({ name: z.string().nullish().catch(undefined) })
      .passthrough()
      .nullish()
      .catch(undefined),
    _embedded: z
      .object({
        stats: z
          .object({ usersCount: z.number().nullish().catch(undefined) })
          .passthrough()
          .nullish()
          .catch(undefined),
      })
      .passthrough()
      .nullish()
      .catch(undefined),
    lastMembershipUpdated: z.string().nullish().catch(undefined),
  })
  .passthrough();

/** Only the assignments a rule contributes. */
const snapshotRuleSchema = z
  .object({
    actions: z
      .object({
        assignUserToGroups: z
          .object({ groupIds: z.array(z.string()).nullish().catch(undefined) })
          .passthrough()
          .nullish()
          .catch(undefined),
      })
      .passthrough()
      .nullish()
      .catch(undefined),
  })
  .passthrough();

/** Only what names an app. */
const snapshotAppSchema = z
  .object({
    id: z.string(),
    label: z.string().nullish().catch(undefined),
    name: z.string().nullish().catch(undefined),
  })
  .passthrough();

/** The validated, projected inputs every report on this snapshot shares. */
interface JoinInputs {
  /** Group rows in the joins' own input shape. */
  candidates: OrphanCandidateGroup[];
  /** Group ids some rule assigns users to. */
  filled: Set<string>;
  /** Group id → the names of the apps assigned to it. */
  appsByGroup: Map<string, string[]>;
  /** Group ids with a stored app assignment. */
  appLinked: Set<string>;
  /** Rows dropped for failing schema validation, across all four collections. */
  dropped: number;
  /** The collections, named as `resolveCount`'s sentences name them. */
  groups: NamedSource;
  rules: NamedSource;
  apps: NamedSource;
  appGroups: NamedSource;
  /** Epoch millis of the last completed group walk, or `null`. */
  lastGroupWalkAt: number | null;
}

/**
 * Validate and project the snapshot into the shape the joins take.
 *
 * The `?? 0` and `|| id` fallbacks match `toGroupSummary`, so a group named in
 * an exported row is named the same way on the tab the row deep-links to.
 */
export function readJoinInputs(snapshot: OrgSnapshotView): JoinInputs {
  const rawGroups = snapshot.groups.rows;
  const rawRules = snapshot.rules.rows;
  const rawApps = snapshot.apps.rows;

  const groupRows = parseOktaList(snapshotGroupSchema, rawGroups, 'SNAPSHOT report groups');
  const ruleRows = parseOktaList(snapshotRuleSchema, rawRules, 'SNAPSHOT report rules');
  const appRows = parseOktaList(snapshotAppSchema, rawApps, 'SNAPSHOT report apps');

  const dropped =
    rawGroups.length -
    groupRows.length +
    (rawRules.length - ruleRows.length) +
    (rawApps.length - appRows.length);

  const candidates: OrphanCandidateGroup[] = groupRows.map((group) => ({
    id: group.id,
    name: group.profile?.name || group.id,
    memberCount: group._embedded?.stats?.usersCount ?? 0,
    type: group.type ?? undefined,
    lastMembershipUpdated: group.lastMembershipUpdated ?? undefined,
  }));

  const filled = groupIdsFilledByRules(
    ruleRows.map((rule) => ({ groupIds: rule.actions?.assignUserToGroups?.groupIds ?? [] })),
  );

  const appNames = new Map<string, string>();
  for (const app of appRows) appNames.set(app.id, app.label || app.name || app.id);

  const recordIds = snapshot.appGroups.records.map((record) => record.id);
  const appsByGroup = appNamesByGroup(recordIds, appNames);

  const appLinked = new Set<string>();
  for (const recordId of recordIds) {
    const split = splitShardedId(recordId);
    if (split) appLinked.add(split.entityId);
  }

  return {
    candidates,
    filled,
    appsByGroup,
    appLinked,
    dropped,
    groups: { source: collectionSource(snapshot.groups), noun: 'groups' },
    rules: { source: collectionSource(snapshot.rules), noun: 'group rules' },
    apps: { source: collectionSource(snapshot.apps), noun: 'applications' },
    appGroups: { source: collectionSource(snapshot.appGroups), noun: 'app group assignments' },
    lastGroupWalkAt: snapshot.groups.lastFullWalkAt,
  };
}

/**
 * Turn findings plus a verdict into export rows. Two rules are enforced here
 * rather than trusted to callers:
 *
 * - `value === null` yields no rows at all — the tab renders the sentence
 *   instead of a Download control.
 * - A `partial` verdict writes the resolution's own `note` onto every row,
 *   never a descriptor-authored sentence, because the note names which
 *   collection fell short.
 */
function toSnapshotRows(
  findings: readonly GroupFinding[],
  caveat: string,
  resolution: CountResolution,
  dropped: number,
): SnapshotRows<ReportRow> {
  const completeness = resolution.status === 'partial' ? (resolution.note ?? '') : '';
  const rows =
    resolution.value === null
      ? []
      : findings.map((finding) => ({
          groupId: finding.id,
          groupName: finding.name,
          finding: finding.detail,
          caveat,
          completeness,
        }));
  return { rows, resolution, dropped };
}

/**
 * *Empty groups nothing fills*, as export rows.
 *
 * Rules and assignments are read to exclude groups, so both are gates: a
 * half-read list would report filled groups as unfilled.
 */
export function readGroupCleanupRows(snapshot: OrgSnapshotView): SnapshotRows<ReportRow> {
  const input = readJoinInputs(snapshot);
  const findings = findCleanupCandidates(input.candidates, input.filled, input.appLinked);
  const resolution = resolveReportCount({
    counted: input.groups,
    gates: [input.rules, input.appGroups],
    count: findings.length,
  });
  return toSnapshotRows(findings, CLEANUP_CAVEAT, resolution, input.dropped);
}

/**
 * *App access no rule maintains*, as export rows.
 *
 * The population comes out of the assignments, so an unfinished assignment walk
 * shortens the list without corrupting it — a floor. Rules stay a gate.
 */
export function readUnmaintainedAppAccessRows(snapshot: OrgSnapshotView): SnapshotRows<ReportRow> {
  const input = readJoinInputs(snapshot);
  const findings = findUnmaintainedAppAccess(input.candidates, input.filled, input.appsByGroup);
  const resolution = resolveReportCount({
    counted: input.groups,
    floors: [input.appGroups, input.apps],
    gates: [input.rules],
    count: findings.length,
  });
  return toSnapshotRows(findings, APP_ACCESS_CAVEAT, resolution, input.dropped);
}

/**
 * *App access with no membership change in N months*, as export rows.
 *
 * Two rules carry over from the Home row: the clock is the anchor — the last
 * complete group read, never `Date.now()` — and a missing or stale anchor
 * suppresses the report outright, meaning no rows and no Download control. The
 * caveat rides along as a cell on every row.
 *
 * @param now - Injected clock. Decides only whether the anchor is fresh enough
 * to certify anything; dormancy intervals are measured against the anchor.
 */
export function readDormantAccessRows(
  snapshot: OrgSnapshotView,
  now: number = Date.now(),
): SnapshotRows<ReportRow> {
  const input = readJoinInputs(snapshot);
  const anchor = resolveDormantAnchor(input.lastGroupWalkAt, now);
  const findings = anchor.usable
    ? findDormantAccess(input.candidates, input.filled, input.appsByGroup, anchor.at)
    : [];
  const resolution = resolveReportCount(
    {
      counted: input.groups,
      floors: [input.appGroups, input.apps],
      gates: [input.rules],
      count: findings.length,
    },
    anchor.usable ? undefined : dormantAnchorNote(anchor.reason, formatDateShort(anchor.at)),
  );
  const caveat = anchor.usable
    ? dormantAccessCaveat(formatDateShort(anchor.at))
    : DORMANT_ACCESS_CAVEAT_UNANCHORED;
  return toSnapshotRows(findings, caveat, resolution, input.dropped);
}
