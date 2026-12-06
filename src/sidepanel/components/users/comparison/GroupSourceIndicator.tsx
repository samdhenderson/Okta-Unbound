/**
 * @module sidepanel/components/users/comparison/GroupSourceIndicator
 * @description The per-row detail on a group diff row: how that membership was granted, and how
 * far the answer can be trusted.
 *
 * @remarks
 * - Two visual registers, shared with {@link AppScopeIndicator}: a chip is a proven answer, and
 *   muted italic text is anything the reader must not act on as proven. The split is
 *   `membershipAnalysis.isDeducedAttribution`'s, not this component's.
 * - It never names one rule when the classifier holds a candidate set, never collapses several
 *   attributed rules into one, and never renders a missing classification as "added by hand": an
 *   absent membership renders nothing.
 * - Captions are `GroupMembershipsList`'s vocabulary verbatim, so the same evidence reads one way
 *   on both screens.
 * - Rule and group names are untrusted Okta data: escaped React text, truncated rather than
 *   overflowing, never logged.
 */
import React from 'react';
import { membershipSourceLine, sourceLineLabel } from '../../../../shared/membership/sourceLine';
import type { GroupMembership } from '../../../../shared/types';

/**
 * Which visual register a line belongs in: `answer` is proven and rendered as a
 * chip, `nonAnswer` is a deduction or an absent classification and is rendered
 * muted italic. The decision is `membershipSourceLine`'s `proven`, not this
 * module's: only the rendering is local.
 */
type SourceTone = 'answer' | 'nonAnswer';

/** Classes shared by both registers; the rule text truncates instead of overflowing the row. */
const baseClasses = 'min-w-0 truncate text-xs';

/**
 * The neutral chip recipe for a proven answer: a rule grant is not a problem, so
 * no status colour. Border-less: on every row of a long diff, outlines read as a
 * grid of boxes rather than annotation. The neutral fill carries the meaning.
 */
const chipClasses = 'rounded bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-700';

/** Muted, un-chipped treatment for a deduction or a missing classification. */
const nonAnswerClasses = 'italic text-neutral-600';

/** Per-tone styling, keyed by {@link SourceTone}. */
const toneClasses: Record<SourceTone, string> = {
  answer: chipClasses,
  nonAnswer: nonAnswerClasses,
};

/** Props for {@link GroupSourceIndicator}. */
interface GroupSourceIndicatorProps {
  /**
   * The membership behind this row. Optional because `ComparisonDiffTab` is
   * shared with the Apps tab, whose rows have no membership. Absent renders
   * **nothing**: it is not a synonym for a manual add.
   */
  membership?: GroupMembership;
}

/**
 * One group row's source marker: a neutral chip when the classification was
 * proven, muted italic text when it was a deduction or never happened, nothing at
 * all when no membership was supplied. The visible words are the accessible name;
 * the fuller caveat and any truncated rule name ride on `title`.
 */
const GroupSourceIndicator: React.FC<GroupSourceIndicatorProps> = ({ membership }) => {
  if (!membership) return null;

  const line = membershipSourceLine(membership);
  const label = sourceLineLabel(line);
  const tone: SourceTone = line.proven ? 'answer' : 'nonAnswer';
  return (
    <span
      className={`${baseClasses} ${toneClasses[tone]}`}
      title={`${label} — ${line.description}`}
    >
      {label}
    </span>
  );
};

export default GroupSourceIndicator;
