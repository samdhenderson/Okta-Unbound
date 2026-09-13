/**
 * @module sidepanel/components/groups/detail/mfaSpread
 * @description The paint the MFA enrollment partition takes — pure, so the bar
 * and the bucket list beneath it cannot disagree about which colour a bucket is.
 *
 * Separate from {@link module:sidepanel/components/groups/detail/attributeSpread}
 * because `spreadSegments` walks a sequential ramp in row order, which is right
 * where order is the ranking and wrong where the rows are named buckets.
 */
import { MFA_ENROLLMENT_PAINT } from '../../../theme/chartPalette';
import type { BreakdownRow } from '../../members/memberAnalytics';
import type { SpreadSegment } from './attributeSpread';

/** Paint for a bucket this module does not know about. */
const UNKNOWN_BUCKET = 'var(--color-neutral-300)';

/**
 * The segments an enrollment partition draws, in row order, each painted for the
 * bucket it names rather than for where it sits.
 *
 * Zero-count buckets are dropped so an empty bucket draws no sliver; the card's
 * expanded list still names all three. The `none` bucket **is** drawn — it carries
 * the value `'none'`, not the `NONE_VALUE` sentinel `spreadSegments` skips,
 * because "no factors enrolled" is the finding the card exists to report.
 *
 * @param rows - The enrollment rows, from `computeMfaEnrollment`.
 * @returns The drawable segments, in the shape the shared spread bar consumes.
 */
export function mfaEnrollmentSegments(rows: readonly BreakdownRow[]): SpreadSegment[] {
  const segments: SpreadSegment[] = [];
  for (const row of rows) {
    if (row.count <= 0) continue;
    segments.push({
      row,
      background: MFA_ENROLLMENT_PAINT[row.value] ?? UNKNOWN_BUCKET,
      isTail: false,
    });
  }
  return segments;
}
