/**
 * @module sidepanel/components/members/memberSourceContext
 * @description What the member explorer needs to show, and filter by, for where each member's
 * membership came from.
 *
 * @remarks
 * - Kept in its own module because both the explorer and the filter drawer it renders need the
 *   shape. The drawer imports it from here, so importing it from the explorer would form a
 *   cycle (`knip:circular`).
 */
import type { MemberSourceIndex } from '../../../shared/membership/memberSourceIndex';
import type { MemberSourceBreakdown } from '../../../shared/membership/groupSource';
import { toMemberSourceSegments, type MemberSourceBucket } from '../groups/memberSourceBuckets';

/**
 * Per-member membership source, plus the segments a meter should draw for it.
 * One bundle because the feature is present or absent as a whole.
 */
export interface MemberSourceContext {
  /** Per-member source classification, from `buildMemberSourceIndex`. */
  index: MemberSourceIndex;
  /**
   * The exclusive display segments, in render order, from
   * `toMemberSourceSegments`. Owned by the caller: how many rules earn a named
   * segment is a presentation decision the index does not make.
   */
  segments: MemberSourceBucket[];
}

/**
 * Bundle an analysis's per-member index with the segments a meter should draw for it. Index
 * and breakdown come together, or neither does.
 *
 * @remarks
 * - One without the other is either a meter nothing can filter or a filter with nothing to
 *   label it. So a half-answer is `undefined` rather than a context that would render a lie.
 * - This lives here, not beside `toMemberSourceSegments`. `memberSourceBuckets` must not import
 *   this module, because this module imports from it and the two would form a cycle
 *   (`knip:circular`).
 *
 * @param breakdown - The analyzed manual-vs-rule split, or `null` before the
 *   member analysis has produced one.
 * @param index - Per-member source classification from the same analysis.
 * @returns The bundle, or `undefined` when either half is missing.
 */
export function toMemberSourceContext(
  breakdown: MemberSourceBreakdown | null,
  index: MemberSourceIndex | null,
): MemberSourceContext | undefined {
  if (!breakdown || !index) return undefined;
  return { index, segments: toMemberSourceSegments(breakdown) };
}
