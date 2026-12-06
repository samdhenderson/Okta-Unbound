/**
 * @module sidepanel/components/members/MemberSourceFilterBar
 * @description The membership-source meter, as a filter control.
 *
 * @remarks
 * - The bar gives proportion at a glance and one `FilterPill` per segment narrows the list.
 *   Pills rather than a clickable bar, because at the 360px floor a one-member segment is a
 *   4px sliver, which is not a hit target.
 * - The bar is `aria-hidden`. Every number it encodes is printed on the pills.
 * - This is the whole readout on the Members tab, so everything `MemberSourceMeter`'s legend
 *   carries survives here: each bucket's label, its percentage, and how many rules the
 *   aggregated tail folded in. That last one is a line of text under the pills, not a
 *   `title`, because a fact nobody can read without hovering is not stated.
 * - The tail's members are resolved by the caller, not here: `useMemberCohort` unions the
 *   `rule:<id>` sets the meter did not show.
 */
import React from 'react';
import FilterPill from '../shared/FilterPill';
import type { MemberSourceBucket } from '../groups/memberSourceBuckets';
import { pluralNoun } from '../../../shared/utils/plural';

/** Props for {@link MemberSourceFilterBar}. */
export interface MemberSourceFilterBarProps {
  /** The exclusive segments, in render order, from `toMemberSourceSegments`. */
  segments: MemberSourceBucket[];
  /** Bucket keys currently filtered on. */
  activeKeys: ReadonlySet<string>;
  /** Toggle one bucket's filter. */
  onToggle: (key: string, label: string) => void;
  /** Drop every source filter: the "All" pill. */
  onClearAll: () => void;
  /** Total analyzed members, shown on the "All" pill. */
  total: number;
}

/** The source meter with a filter pill per segment. */
const MemberSourceFilterBar: React.FC<MemberSourceFilterBarProps> = ({
  segments,
  activeKeys,
  onToggle,
  onClearAll,
  total,
}) => {
  // A zero-count segment is dropped rather than drawn as an empty slice or
  // offered as a pill that would filter to nobody.
  const filled = segments.filter((segment) => segment.count > 0);
  const aggregated = filled.reduce(
    (count, segment) => count + (segment.aggregatedRuleCount ?? 0),
    0,
  );
  if (filled.length === 0) return null;

  return (
    <div className="space-y-2">
      <div aria-hidden="true" className="flex h-2 w-full overflow-hidden rounded-md bg-neutral-100">
        {filled.map((segment) => (
          <div
            key={segment.key}
            className={`min-w-1 ${segment.barClass}`}
            style={{ width: `${segment.percent}%`, backgroundColor: segment.color }}
          />
        ))}
      </div>

      <div className="flex flex-wrap gap-(--sp-inline)">
        <FilterPill
          active={activeKeys.size === 0}
          onClick={onClearAll}
          title={`All ${total.toLocaleString()} analyzed members`}
        >
          All {total.toLocaleString()}
        </FilterPill>
        {filled.map((segment) => (
          <FilterPill
            key={segment.key}
            active={activeKeys.has(segment.key)}
            onClick={() => onToggle(segment.key, segment.label)}
            title={segment.description}
          >
            {/* The swatch is what ties a pill back to its slice of the bar; the
                bar is `aria-hidden`, so the colour is decoration here too and
                the pill's text carries the meaning. */}
            <span
              aria-hidden="true"
              className={`me-1.5 inline-block h-2 w-2 shrink-0 rounded-full align-middle ${segment.dotClass}`}
              style={{ backgroundColor: segment.color }}
            />
            {segment.label} {segment.count.toLocaleString()}{' '}
            <span className="font-normal opacity-80">({segment.percent}%)</span>
          </FilterPill>
        ))}
      </div>

      {/* The aggregated tail always states what it hid. */}
      {aggregated > 0 && (
        <p className="text-xs text-neutral-600">
          &ldquo;Other rules&rdquo; folds in +{aggregated} more {pluralNoun(aggregated, 'rule')}.
        </p>
      )}
    </div>
  );
};

export default MemberSourceFilterBar;
