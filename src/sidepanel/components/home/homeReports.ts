/**
 * @module sidepanel/components/home/homeReports
 * @description The Home tab's reports: findings you can read in place, not
 * numbers you have to go and rebuild.
 *
 * A report is one question over rows the org snapshot already holds, so each
 * costs **zero requests**. Unlike an org-card finding — a count with a filtered
 * list behind it — a report's matching entities are worth naming, so the row
 * expands and names them.
 *
 * Every count goes through
 * {@link module:sidepanel/components/home/orgFigures.resolveCount}, the same
 * function the org card's findings use, so a report with an unread collection
 * behind it shows an em dash and names the missing read — and shows **no
 * findings at all** rather than whatever its half-read collections produced.
 *
 * A report reports; it never recommends. Labels say what was *found*, and every
 * expanded report carries
 * {@link module:sidepanel/components/groups/ruleOrphans.INVISIBLE_MAINTAINERS}
 * naming what its join cannot see. The dormant-access report narrows that
 * sentence instead of repeating it, and earns the stronger claim with the
 * stricter precondition in {@link ReportInput.suppressed}.
 */
import {
  resolveCount,
  type CountInput,
  type CountResolution,
  type OrgFigureStatus,
} from './orgFigures';
import type { GroupFinding } from '../groups/ruleOrphans';

/**
 * How many findings a report row lists when expanded. The row says so whenever
 * it is truncating; everything beyond the cap is reachable on the finding's own
 * tab.
 */
export const REPORT_PREVIEW_LIMIT = 25;

/**
 * What the MFA-coverage launcher says before anything is picked. The one
 * question on this card whose answer is not free — a factor read per member —
 * so the row states the cost up front rather than showing a number.
 */
export const MFA_SCAN_CAVEAT =
  'This one is not free. Coverage is a factor read per member, so picking a group opens that ' +
  'group and arms the scan there — nothing is read until you start it.';

/**
 * What the launcher says when the group collection was never walked: a chooser
 * built from whatever rows happened to be on disk would present an unread org as
 * an org with three groups in it.
 */
export const MFA_UNAVAILABLE_NOTE =
  'Groups have not been read yet, so there is nothing to choose from. Refresh the org snapshot ' +
  'above, then come back.';

/**
 * What the launcher adds when the group walk did not finish. A partial list is
 * still usable — every group in it is real — but it may not imply completeness.
 */
export const MFA_PARTIAL_NOTE =
  'The last group read did not finish, so a group missing from this list may simply be unread.';

/** One report row. */
export interface HomeReport {
  /** Stable key, for React and for tests. */
  key: string;
  /** The report title: what was found, phrased as a noun the row can head. */
  label: string;
  /** See {@link module:sidepanel/components/home/orgFigures.subCountStatus}. */
  status: OrgFigureStatus;
  /** How many were found, or `null` when nothing behind it supports a number. */
  value: number | null;
  /** What the number is out of, or why there is not one. */
  note?: string;
  /**
   * The entities found, capped at {@link REPORT_PREVIEW_LIMIT} — and empty
   * whenever {@link HomeReport.value} is `null`, so a report that cannot state a
   * number cannot leak a partial list of names either.
   */
  findings: GroupFinding[];
  /** What this report cannot see. Shown whenever the row is open. */
  caveat: string;
}

/** Everything one report row is built from. */
export interface ReportInput extends Omit<CountInput, 'count'> {
  /** Stable key. */
  key: string;
  /** The report title. */
  label: string;
  /** Every matching entity, before the preview cap. */
  findings: GroupFinding[];
  /** What this report cannot see. */
  caveat: string;
  /**
   * A precondition this report failed, stated as the line to show instead of a
   * number — omitted when there is none.
   *
   * `resolveCount` answers "were the collections behind this read?". A report
   * can have a further precondition that is not about a collection: the
   * dormant-access report is measured from the last complete group walk, so it
   * is withheld when that anchor is missing or older than
   * {@link module:sidepanel/components/groups/ruleOrphans.DORMANT_ANCHOR_MAX_AGE_DAYS},
   * even when every collection read cleanly.
   */
  suppressed?: string;
}

/**
 * Resolve one report's count against its collections and its own precondition.
 *
 * Separate from {@link buildReport} so a report's **export** applies the
 * identical rule rather than re-deriving it: nothing downstream decides
 * separately whether a number may be published.
 *
 * @param counts - The collections behind the count, and the count itself.
 * @param suppressed - A failed precondition, stated as the line to show instead
 * of a number. See {@link ReportInput.suppressed}.
 * @returns The status, the value (`null` when nothing supports one), and the
 * line explaining it.
 */
export function resolveReportCount(counts: CountInput, suppressed?: string): CountResolution {
  const resolved = resolveCount(counts);
  // A failed precondition only ever *downgrades*: it turns a number into an em
  // dash and never renames a failure the collections already reported, whose
  // sentence points at the read the admin can go and fix.
  const blocked =
    suppressed !== undefined && (resolved.status === 'ok' || resolved.status === 'partial');
  return blocked ? { status: 'unavailable', value: null, note: suppressed } : resolved;
}

/**
 * Build one report row.
 *
 * @param input - See {@link ReportInput}.
 * @returns The report descriptor.
 */
export function buildReport({
  key,
  label,
  findings,
  caveat,
  suppressed,
  ...counts
}: ReportInput): HomeReport {
  const resolved = resolveReportCount({ ...counts, count: findings.length }, suppressed);
  return {
    key,
    label,
    status: resolved.status,
    value: resolved.value,
    note: resolved.note,
    // Gated on the resolved value, not on `findings`: when the collections
    // cannot support a count they cannot support a list of names either.
    findings: resolved.value === null ? [] : findings.slice(0, REPORT_PREVIEW_LIMIT),
    caveat,
  };
}
