/**
 * @module sidepanel/components/groups/detail/MemberSourceNotes
 * @description The two things the Members tab's source strip says that a meter
 * cannot: what "indeterminate" actually means, and which rule accounts for whom.
 *
 * @remarks
 * - The split itself belongs to the shared member explorer's source strip; these two are
 *   commentary about *this group*, so they stay out of a component two surfaces share.
 * - The indeterminate note is text, not a tooltip. Its segment is members whose feeding rule's
 *   condition the client-side evaluator could not resolve, a limit of the evaluator and not a
 *   failed match, and a correction that only appears on hover is one most readers never see.
 * - Rule names are untrusted Okta data: rendered as escaped React text, never logged.
 */
import React, { useState } from 'react';
import { Button, Modal, ScrollableList } from '../../shared';
import RuleLinkRow from './RuleLinkRow';
import { toRuleAttributionRows, type RuleAttributionRow } from '../memberSourceBuckets';
import type { MemberSourceBreakdown } from '../../../../shared/membership/groupSource';
import { pluralNoun } from '../../../../shared/utils/plural';

/** Props for {@link IndeterminateNote}. */
interface IndeterminateNoteProps {
  /** How many members could not be checked against a condition. */
  count: number;
}

/**
 * Explains the strip's indeterminate slice as unevaluated rather than as a
 * failed match.
 */
export const IndeterminateNote: React.FC<IndeterminateNoteProps> = ({ count }) => (
  <p className="text-xs text-neutral-600">
    {count.toLocaleString()} {pluralNoun(count, 'member')} could not be checked against a feeding
    rule&apos;s condition here — that is a limit of the client-side evaluator, not a failed match.
    Open one of them in the Users tab to see the rule explained clause by clause.
  </p>
);

/** How many rules the inline list names before it defers to the reveal. */
const INLINE_RULE_CAP = 3;

/** Props for {@link RuleAttributionRows}. */
interface RuleAttributionRowsProps {
  /** The rows to render, already sliced by the caller. */
  rows: readonly RuleAttributionRow[];
  /** Deep-links a contributing rule in the Rules tab. */
  onNavigateToRule?: (ruleId: string) => void;
}

/**
 * The rows themselves, shared between the capped inline list and the reveal that
 * shows every one of them. One renderer rather than two, because the provenance
 * chip must not diverge: a rule Okta attributed and one the client heuristic
 * deduced are never drawn with the same weight.
 */
const RuleAttributionRows: React.FC<RuleAttributionRowsProps> = ({ rows, onNavigateToRule }) => (
  <ul className="space-y-1.5">
    {rows.map((row) => (
      <li key={row.ruleId}>
        <RuleLinkRow
          name={row.ruleName}
          onSelect={onNavigateToRule ? () => onNavigateToRule(row.ruleId) : undefined}
          trailing={
            <span className="flex items-center gap-2">
              {row.provenanceLabel && (
                <span
                  title={row.provenanceTitle}
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${row.provenanceClass}`}
                >
                  {row.provenanceLabel}
                </span>
              )}
              <span className="text-xs font-semibold text-neutral-600">
                {row.count.toLocaleString()} {pluralNoun(row.count, 'member')}
              </span>
            </span>
          }
        />
      </li>
    ))}
  </ul>
);

/** Props for {@link RuleAttributionList}. */
interface RuleAttributionListProps {
  /** The analyzed split whose `byRule` contributions are listed. */
  breakdown: MemberSourceBreakdown;
  /** Deep-links a contributing rule in the Rules tab. */
  onNavigateToRule?: (ruleId: string) => void;
}

/**
 * The "Attributed to" list: one deep-linkable row per feeding rule, each
 * carrying how many members it accounts for. A deduced row carries a warning
 * chip naming it an inference, so a guess never reads as a fact.
 *
 * It stops at {@link INLINE_RULE_CAP} because it sits in the Members tab's
 * filter drawer, competing with the controls a reader opened the drawer to
 * reach. **+N more** states the tail's size and opens it in a reveal rendering
 * the same rows with the same chips, so the tail is deferred, never dropped.
 */
export const RuleAttributionList: React.FC<RuleAttributionListProps> = ({
  breakdown,
  onNavigateToRule,
}) => {
  const rows = toRuleAttributionRows(breakdown);
  const [revealOpen, setRevealOpen] = useState(false);
  const hidden = Math.max(rows.length - INLINE_RULE_CAP, 0);

  return (
    <div>
      {/*
        `h5`, not `h3`: this renders directly under the explorer drawer's
        `<h4>Source</h4>`, and the outline algorithm reads rank in document
        order, so an `h3` would make a subsection a peer of the roster heading.
      */}
      <h5 className="text-xs font-medium text-neutral-600">Attributed to</h5>
      {rows.length === 0 ? (
        <p className="mt-1.5 text-sm text-neutral-500">
          No member was attributed to a specific rule.
        </p>
      ) : (
        <div className="mt-1.5 space-y-1.5">
          <RuleAttributionRows
            rows={rows.slice(0, INLINE_RULE_CAP)}
            onNavigateToRule={onNavigateToRule}
          />
          {hidden > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRevealOpen(true)}
              title={`Show all ${rows.length.toLocaleString()} rules feeding this group`}
            >
              +{hidden.toLocaleString()} more {pluralNoun(hidden, 'rule')}
            </Button>
          )}
        </div>
      )}

      <Modal
        isOpen={revealOpen}
        onClose={() => setRevealOpen(false)}
        title="Attributed to"
        size="md"
        footer={
          <Button variant="secondary" onClick={() => setRevealOpen(false)}>
            Done
          </Button>
        }
      >
        <div className="space-y-(--sp-rung)">
          <p className="text-sm text-neutral-600">
            All {rows.length.toLocaleString()} {pluralNoun(rows.length, 'rule')} that account for
            members of this group.
          </p>
          <ScrollableList maxHeight="50vh" fillAvailable={false}>
            <RuleAttributionRows rows={rows} onNavigateToRule={onNavigateToRule} />
          </ScrollableList>
        </div>
      </Modal>
    </div>
  );
};

/** Props for {@link MemberSourceNotes}. */
export interface MemberSourceNotesProps {
  /** The analyzed split this commentary is about. */
  breakdown: MemberSourceBreakdown;
  /** Deep-links a contributing rule in the Rules tab. */
  onNavigateToRule?: (ruleId: string) => void;
}

/**
 * Both notes, in the order the strip wants them: the correction first, then the
 * per-rule accounting.
 */
const MemberSourceNotes: React.FC<MemberSourceNotesProps> = ({ breakdown, onNavigateToRule }) => (
  <div className="space-y-3">
    {breakdown.unattributed > 0 && <IndeterminateNote count={breakdown.unattributed} />}
    <RuleAttributionList breakdown={breakdown} onNavigateToRule={onNavigateToRule} />
  </div>
);

export default MemberSourceNotes;
