/**
 * @module sidepanel/components/members/memberSourceContext
 * @description What the member explorer needs to show — and filter by — where each member's membership came from.
 *
 * Its own module because both the explorer and the filter drawer it renders need
 * the shape, and having the drawer import it from the explorer made the two a
 * cycle (`knip:circular`).
 */
import type { MemberSourceIndex } from '../../../shared/membership/memberSourceIndex';
import type { MemberSourceBucket } from '../groups/memberSourceBuckets';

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
