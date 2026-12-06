/**
 * @module guide/chapters/groups/SourceCard
 * @description The Members tab's source readout as the Groups chapter draws it: the source bar, the card it sits on, and the counted version the show plays.
 * @see docs/guide.md
 */
import React, { useMemo } from 'react';
import MemberSourceNotes from '../../../sidepanel/components/groups/detail/MemberSourceNotes';
import MemberSourceFilterBar from '../../../sidepanel/components/members/MemberSourceFilterBar';
import {
  toMemberSourceSegments,
  type MemberSourceBucket,
} from '../../../sidepanel/components/groups/memberSourceBuckets';
import type { MemberSourceBreakdown } from '../../../shared/membership/groupSource';
import { useCountUp } from '../../../sidepanel/hooks/useCountUp';
import { engineeringSplit, noop, splitOf } from './fixtures';

/** Nothing is filtered in the guide, so every pill reads its own share of the whole. */
const NO_SOURCE_FILTER: ReadonlySet<string> = new Set();

/**
 * The segments the Members tab's source bar draws for a split, with each
 * share's percentage rounded the way `MemberSourceMeter` rounds it.
 *
 * `MemberSourceFilterBar` prints `segment.percent` exactly as it is handed it,
 * so the demo org's 90-of-94 share would otherwise reach the page as
 * `95.744680851063829%`. The rounding sits here, in the fixture the chapter
 * owns, because nothing under `src/sidepanel` changes for the guide.
 */
const sourceSegments = (split: MemberSourceBreakdown): MemberSourceBucket[] =>
  toMemberSourceSegments(split).map((segment) => ({
    ...segment,
    percent: Math.round(segment.percent),
  }));

/**
 * The source bar itself, as the Members tab's filter drawer draws it: a
 * proportion bar the screen reader skips, and one pill per source carrying
 * that source's label, count and share. The pills filter the roster in the
 * panel; here they are inert, so `All` stays the active one.
 */
export const SourceBar: React.FC<{ split: MemberSourceBreakdown }> = ({ split }) => (
  <MemberSourceFilterBar
    segments={sourceSegments(split)}
    activeKeys={NO_SOURCE_FILTER}
    onToggle={noop}
    onClearAll={noop}
    total={split.total}
  />
);

/**
 * The card the Members tab draws its source readout in, copied class for class
 * from `MemberFilterDrawer`: one white card, everything inside it on the card
 * itself.
 */
const SOURCE_CARD =
  'space-y-(--sp-rung) rounded-md border border-neutral-200 bg-white p-(--sp-card)';

/**
 * The same card with its side padding devolved to its blocks, for the reader
 * scene: a marked block then starts at the card's edge, which puts its dot in
 * the stage's marker gutter rather than on the card.
 */
export const SOURCE_CARD_BLED =
  'space-y-(--sp-rung) rounded-md border border-neutral-200 bg-white py-(--sp-card)';

/**
 * The source card for the show: the filter bar and this group's notes, fed one
 * split that counts. The two shares climb from nothing together and the total
 * is their sum on every frame, so every pill's count and share, and the member
 * count on the rule they are attributed to, are true mid-count and settle at
 * once. The bar's proportions hold throughout; only the wipe reveals it.
 *
 * No `Source` heading, unlike the reader scene's: the show's own headline is
 * the page's `h2` and a scene heading does not stand between them, so a fourth
 * rank here would skip one.
 */
export const CountedMembers: React.FC = () => {
  const ruleBased = useCountUp(engineeringSplit.ruleBased).value;
  const direct = useCountUp(engineeringSplit.direct).value;
  const split = useMemo(() => splitOf(ruleBased, direct), [ruleBased, direct]);
  return (
    <div className={SOURCE_CARD}>
      <div className="space-y-3">
        <div className="guide-wipe">
          <SourceBar split={split} />
        </div>
        <MemberSourceNotes breakdown={split} onNavigateToRule={noop} />
      </div>
    </div>
  );
};
