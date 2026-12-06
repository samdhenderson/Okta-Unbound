/**
 * @module sidepanel/components/users/BlastRadiusReport
 * @description The report an admin opts into before saving a profile edit: "if I make this
 * change, what happens to this user's group access?"
 *
 * @remarks
 * - Two views of one answer, switched by a pill. *Groups* is the consequence: what access is
 *   gained, lost, or declined to call. *Rules* is the cause. The same report backs both, and
 *   the switch recomputes nothing.
 * - `not-computed` renders nothing, because the parent owns the button that asks.
 * - `unavailable` says no prediction is possible, which is not the same as "no changes".
 * - `computed` renders the report, and one with zero effects says so explicitly rather than
 *   rendering as an absence.
 * - Second-order effects are named, not resolved. A group row or rule row can disclose the rules
 *   that read the groups this edit moves (`BlastRadiusCascade`), and the report does not
 *   predict whether those rules flip.
 *
 * @see docs/claims.md
 */
import React, { useMemo, useState } from 'react';
import { AlertMessage, EmptyState, Eyebrow, FilterPill, type GroupNameResolver } from '../shared';
import BlastRadiusGroupRow from './BlastRadiusGroupRow';
import { cascadeLinesByGroupId, type CascadeLine } from './cascadeLines';
import type { CascadeGroupBlock } from './BlastRadiusCascade';
import BlastRadiusRuleRow from './BlastRadiusRuleRow';
import type {
  BlastRadiusReport as BlastRadiusReportData,
  GroupEffect,
  RuleEffect,
  RuleTransition,
} from '../../../shared/membership/blastRadiusTypes';
import type { OktaUser } from '../../../shared/types';
import type { RuleGroupContext } from '../../../shared/ruleEvaluator';

/** Props for {@link BlastRadiusReport}. */
export interface BlastRadiusReportProps {
  /**
   * The report to render, from `useBlastRadius`. `not-computed` renders nothing,
   * so a parent may mount this unconditionally.
   */
  report: BlastRadiusReportData;
  /** Extra classes on the outer container: layout and spacing only. */
  className?: string;
  /**
   * Names the group ids inside each rule's condition, from `useBlastRadius`'s
   * `resolveGroupName`. Passed straight through to the rule rows; this view
   * fetches nothing.
   */
  resolveGroupName?: GroupNameResolver;
  /**
   * The **post-draft** user, threaded to each rule row so its condition can be
   * broken down clause by clause. It comes from the same commit as the report, so
   * the breakdown describes the draft the verdicts describe. Omitted, the rows
   * render their conditions as flat text.
   */
  drafted?: OktaUser;
  /**
   * The user's **complete** group list, so `isMemberOf*` clauses in a breakdown
   * reach a verdict. **Omit rather than pass a subset.**
   */
  groupContext?: RuleGroupContext;
}

/** Which of the two views the pills have selected. */
type ReportView = 'groups' | 'rules';

/**
 * The transitions that constitute an *affected* rule; the rest are carried but
 * collapsed into the trailing count. Typed against {@link RuleTransition}, so a
 * new arm has to be classified here rather than defaulting into "unaffected".
 *
 * `unchanged-unevaluable` sits outside it: the rule could not be read, but the
 * edit provably does not reach it, and this view answers what the edit changes.
 */
const AFFECTED_TRANSITIONS: ReadonlySet<RuleTransition> = new Set<RuleTransition>([
  'starts-matching',
  'stops-matching',
  'undetermined',
]);

/** A titled block of group rows, or nothing when the block is empty. */
const GroupSection: React.FC<{
  title: string;
  effects: readonly GroupEffect[];
  cascadeLines: ReadonlyMap<string, readonly CascadeLine[]>;
  openRowIds: ReadonlySet<string>;
  onToggle: (rowId: string) => void;
}> = ({ title, effects, cascadeLines, openRowIds, onToggle }) =>
  effects.length === 0 ? null : (
    <section className="flex flex-col gap-2">
      <Eyebrow as="h3">{title}</Eyebrow>
      <ul className="space-y-(--sp-rung)">
        {effects.map((effect) => (
          <BlastRadiusGroupRow
            key={effect.groupId}
            effect={effect}
            cascade={cascadeLines.get(effect.groupId)}
            expanded={openRowIds.has(effect.groupId)}
            onToggle={onToggle}
          />
        ))}
      </ul>
    </section>
  );

/** A titled block of rule rows, or nothing when the block is empty. */
const RuleSection: React.FC<{
  title: string;
  effects: readonly RuleEffect[];
  resolveGroupName?: GroupNameResolver;
  cascadeLines: ReadonlyMap<string, readonly CascadeLine[]>;
  openRowIds: ReadonlySet<string>;
  onToggle: (rowId: string) => void;
  drafted?: OktaUser;
  groupContext?: RuleGroupContext;
}> = ({
  title,
  effects,
  resolveGroupName,
  cascadeLines,
  openRowIds,
  onToggle,
  drafted,
  groupContext,
}) =>
  effects.length === 0 ? null : (
    <section className="flex flex-col gap-2">
      <Eyebrow as="h3">{title}</Eyebrow>
      <ul className="space-y-(--sp-rung)">
        {effects.map((effect) => (
          <BlastRadiusRuleRow
            key={effect.ruleId}
            effect={effect}
            resolveGroupName={resolveGroupName}
            cascadeBlocks={blocksFor(effect, cascadeLines)}
            expanded={openRowIds.has(effect.ruleId)}
            onToggle={onToggle}
            drafted={drafted}
            groupContext={groupContext}
          />
        ))}
      </ul>
    </section>
  );

/**
 * The cascade blocks for one rule row: its target groups that the report moved.
 * `cascadeLines` is keyed only by *affected* groups, so this is scoped for free.
 *
 * @param cascadeLines - Affected group id → its cascade lines.
 * @returns One block per affected target group, in the rule's own target order.
 */
function blocksFor(
  effect: RuleEffect,
  cascadeLines: ReadonlyMap<string, readonly CascadeLine[]>,
): CascadeGroupBlock[] {
  return effect.targetGroupIds
    .map((groupId, index) => ({
      groupId,
      groupName: effect.targetGroupNames[index] ?? groupId,
      lines: cascadeLines.get(groupId),
    }))
    .filter((block): block is CascadeGroupBlock => block.lines !== undefined);
}

/** The blast-radius report for one proposed profile edit. */
const BlastRadiusReport: React.FC<BlastRadiusReportProps> = ({
  report,
  className = '',
  resolveGroupName,
  drafted,
  groupContext,
}) => {
  const [view, setView] = useState<ReportView>('groups');
  // Open panels live here because the pill switch unmounts every row. One set
  // serves both views: group ids and rule ids cannot collide.
  const [openRowIds, setOpenRowIds] = useState<ReadonlySet<string>>(() => new Set());
  const toggleRow = React.useCallback((rowId: string) => {
    setOpenRowIds((open) => {
      const next = new Set(open);
      if (!next.delete(rowId)) next.add(rowId);
      return next;
    });
  }, []);
  const cascadeLines = useMemo(() => cascadeLinesByGroupId(report), [report]);

  const { added, removed, notPredicted } = useMemo(
    () => ({
      added: report.groups.filter((effect) => effect.kind === 'added'),
      removed: report.groups.filter((effect) => effect.kind === 'removed'),
      notPredicted: report.groups.filter((effect) => effect.kind === 'not-predicted'),
    }),
    [report.groups],
  );

  // A prediction is an effect the engine asserted: an added or removed group in the
  // Groups view, a rule that starts or stops matching in the Rules view. Judged per view,
  // so the line never sits over a view that predicts nothing. From the types, never copy.
  const showsPrediction =
    view === 'groups'
      ? report.groups.some((effect) => effect.kind !== 'not-predicted')
      : report.rules.some(
          (effect) =>
            effect.transition === 'starts-matching' || effect.transition === 'stops-matching',
        );

  const { starts, stops, undetermined, unaffectedCount, outOfReachCount } = useMemo(() => {
    const affected = report.rules.filter((effect) => AFFECTED_TRANSITIONS.has(effect.transition));
    return {
      starts: affected.filter((effect) => effect.transition === 'starts-matching'),
      stops: affected.filter((effect) => effect.transition === 'stops-matching'),
      undetermined: affected.filter((effect) => effect.transition === 'undetermined'),
      unaffectedCount: report.rules.length - affected.length,
      // Counted separately: these rules were never read, which is a different
      // fact from a verdict that held.
      outOfReachCount: report.rules.filter(
        (effect) => effect.transition === 'unchanged-unevaluable',
      ).length,
    };
  }, [report.rules]);

  // Nobody has asked yet. The parent owns the control that asks.
  if (report.status === 'not-computed') return null;

  if (report.status === 'unavailable') {
    return (
      <div className={className}>
        <AlertMessage
          message={{
            type: 'info',
            text: "This org's group rules could not be loaded, so no prediction can be made about this edit. That is not the same as predicting no change.",
          }}
        />
      </div>
    );
  }

  const groupCount = report.groups.length;
  const ruleCount = starts.length + stops.length + undetermined.length;

  if (groupCount === 0 && ruleCount === 0) {
    return (
      <div className={`flex flex-col gap-(--sp-rung) ${className}`}>
        <EmptyState
          icon="check"
          title="No group changes predicted"
          description="No group rule's verdict about this user moves under this edit, so no membership is predicted to change."
        />
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-(--sp-rung) ${className}`}>
      <div
        className="flex flex-wrap items-center gap-(--sp-inline)"
        role="group"
        aria-label="Report view"
      >
        <FilterPill active={view === 'groups'} onClick={() => setView('groups')}>
          Groups {groupCount}
        </FilterPill>
        <FilterPill active={view === 'rules'} onClick={() => setView('rules')}>
          Rules {ruleCount}
        </FilterPill>
      </div>

      {showsPrediction && (
        <p className="text-xs text-neutral-500">
          Worked out from the rule&rsquo;s conditions; Okta applies rules after you save.
        </p>
      )}

      {view === 'groups' ? (
        <div className="flex flex-col gap-(--sp-rung)">
          {groupCount === 0 ? (
            <p className="text-sm text-neutral-600">
              No membership is predicted to change, even though rules below move.
            </p>
          ) : (
            <>
              <GroupSection
                title="Added"
                effects={added}
                cascadeLines={cascadeLines}
                openRowIds={openRowIds}
                onToggle={toggleRow}
              />
              <GroupSection
                title="Removed"
                effects={removed}
                cascadeLines={cascadeLines}
                openRowIds={openRowIds}
                onToggle={toggleRow}
              />
              <GroupSection
                title="Not predicted"
                effects={notPredicted}
                cascadeLines={cascadeLines}
                openRowIds={openRowIds}
                onToggle={toggleRow}
              />
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-(--sp-rung)">
          {ruleCount === 0 ? (
            <p className="text-sm text-neutral-600">
              No rule&rsquo;s verdict about this user moves.
            </p>
          ) : (
            <>
              <RuleSection
                title="Starts matching"
                effects={starts}
                resolveGroupName={resolveGroupName}
                cascadeLines={cascadeLines}
                openRowIds={openRowIds}
                onToggle={toggleRow}
                drafted={drafted}
                groupContext={groupContext}
              />
              <RuleSection
                title="Stops matching"
                effects={stops}
                resolveGroupName={resolveGroupName}
                cascadeLines={cascadeLines}
                openRowIds={openRowIds}
                onToggle={toggleRow}
                drafted={drafted}
                groupContext={groupContext}
              />
              <RuleSection
                title="Could not be evaluated"
                effects={undetermined}
                resolveGroupName={resolveGroupName}
                cascadeLines={cascadeLines}
                openRowIds={openRowIds}
                onToggle={toggleRow}
                drafted={drafted}
                groupContext={groupContext}
              />
            </>
          )}
          {unaffectedCount > 0 && (
            <p className="text-xs text-neutral-500">
              {unaffectedCount === 1
                ? 'And 1 rule is unaffected by this edit.'
                : `And ${unaffectedCount} rules are unaffected by this edit.`}{' '}
              {/* Say what the count is hiding: collapsed because the edit cannot
                  reach them, not because they were read and held. */}
              {outOfReachCount > 0 &&
                (outOfReachCount === 1
                  ? '1 of those could not be read, but it reads no attribute this edit changes.'
                  : `${outOfReachCount} of those could not be read, but none reads an attribute this edit changes.`)}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default BlastRadiusReport;
