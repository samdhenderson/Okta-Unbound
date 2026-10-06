/**
 * @module sidepanel/components/rules/RuleTargetsEditor
 * @description The rule detail rung's *Then add to groups* card, read-only and
 * in edit mode.
 *
 * **Direction A** of the target-groups handoff: groups are edited inside the
 * card that lists them, not from the strip. The card's `actions` slot holds
 * **Edit groups**, which becomes **Done editing**; the verb is scoped to this
 * section's data, so it lives in the section (`docs/action-bars.md`). It is
 * omitted — never disabled — when the rule is Broken, when no Okta tab can
 * serve the write, or when the rung has no reload to follow it with.
 *
 * In edit mode each target is a {@link RuleTargetRow}, an inline picker stages
 * additions, and the footer states the net change and offers **Review change**
 * — or, when there is nothing that could be saved, the one sentence that says
 * why, and no review control at all. The draft is `hooks/useRuleTargetEdit`'s;
 * the run is the rung's (`useRuleTargetRun`), so this component writes nothing.
 */
import React from 'react';
import { Button, DetailSection, EntityLink, ListRow } from '../shared';
import MissingGroupChip from './MissingGroupChip';
import RuleTargetRow from './RuleTargetRow';
import RuleTargetPicker, { type GroupHit } from './RuleTargetPicker';
import { MAX_RULE_TARGETS } from '../../../shared/rules/ruleTargets';
import { pluralize } from '../../../shared/utils/plural';
import type { FormattedRule } from '../../../shared/types';
import type { EditBlock, RuleTargetEdit, TargetGroup } from '../../hooks/useRuleTargetEdit';

/** Props for {@link RuleTargetsEditor}. */
export interface RuleTargetsEditorProps {
  /** The rule on screen. */
  rule: FormattedRule;
  /** The card's draft, from `useRuleTargetEdit`. */
  edit: RuleTargetEdit;
  /** Whether **Edit groups** is offered. `false` omits it. */
  canEdit: boolean;
  /** Open the confirm on the staged change. */
  onReview: () => void;
  /** Search the org's groups by name, for the picker. */
  searchGroups: (query: string) => Promise<GroupHit[]>;
  /**
   * Move a target group to another rule. Omitted, the rows offer no move — the
   * seam the move flow plugs into.
   */
  onMove?: (group: TargetGroup) => void;
  /** Play the one-shot `affirm-flash` on the read-only groups, after a save. */
  flash?: boolean;
  /** Called when the flash ends, so the host can clear it. */
  onFlashEnd?: () => void;
}

/** Why there is nothing to review, as the footer says it. */
function blockSentence(block: EditBlock, nextCount: number): string {
  switch (block) {
    case 'over-limit':
      return `This change would leave ${pluralize(nextCount, 'target group')}. A rule holds at most ${MAX_RULE_TARGETS}.`;
    case 'zero':
      return 'A rule needs at least one target group.';
    case 'unchanged':
      return 'Nothing changed. These groups match what Okta has.';
    case 'broken':
      return 'This rule is Broken. Okta won’t accept edits to its target groups until its condition is fixed in Okta.';
  }
}

/** The read-only chips: a name opens the group, an unnamed id still does, a deleted one says so. */
const RuleTargetChips: React.FC<{ rule: FormattedRule }> = ({ rule }) => (
  <div className="flex flex-wrap gap-(--sp-inline)">
    {rule.groupIds.map((groupId, index) => {
      const groupName = rule.groupNames?.[index];
      // A `groupNames` entry equal to the id is the upstream formatter's own
      // "unresolved" marker, not a name.
      const resolvedName = groupName !== groupId ? groupName : undefined;
      // Only the producer knows whether the group inventory was complete enough
      // to read an absence as a deletion, so this reads its verdict (D-061).
      if (rule.missingGroupIds?.includes(groupId)) {
        return <MissingGroupChip key={groupId} groupId={groupId} />;
      }
      return resolvedName ? (
        <EntityLink
          key={groupId}
          type="group"
          id={groupId}
          name={resolvedName}
          copyId
          copyIdLabel={`Copy group id ${groupId}`}
        />
      ) : (
        // Known only by id: `EntityLink` states the absence and still opens the
        // group, because a valid id is a valid destination (I-017).
        <EntityLink
          key={groupId}
          type="group"
          id={groupId}
          unresolvedReason="This rule assigns to this group id. No name for it was loaded into this view."
        />
      );
    })}
  </div>
);

/**
 * The *Then add to groups* card.
 *
 * @param props - See {@link RuleTargetsEditorProps}.
 */
const RuleTargetsEditor: React.FC<RuleTargetsEditorProps> = ({
  rule,
  edit,
  canEdit,
  onReview,
  searchGroups,
  onMove,
  flash = false,
  onFlashEnd,
}) => {
  const missingTargetCount = rule.missingGroupIds?.length ?? 0;
  const editing = edit.editMode && canEdit;
  const staged = edit.added.length + edit.removed.length;
  const nextCount = edit.nextGroupIds.length;
  // Past the limit the kept rows are not what the reader has to act on; the
  // staged ones are. They collapse to one count line.
  const collapseKept = edit.rows.length > MAX_RULE_TARGETS;
  const keptCount = edit.rows.filter((row) => row.change === 'kept').length;

  const description =
    rule.groupIds.length > 0
      ? missingTargetCount > 0
        ? `Everyone the condition matches is added to each of these. ${missingTargetCount === 1 ? 'One target no longer exists' : `${missingTargetCount} targets no longer exist`}, so that part of the rule does nothing.`
        : 'Everyone the condition matches is added to each of these.'
      : undefined;

  const action = editing ? (
    <Button variant="ghost" size="sm" onClick={edit.end}>
      Done editing
    </Button>
  ) : canEdit ? (
    <Button variant="secondary" size="sm" icon="users" onClick={edit.begin}>
      Edit groups
    </Button>
  ) : undefined;

  return (
    <DetailSection title="Then add to groups" description={description} actions={action}>
      {!editing && rule.groupIds.length > 0 && (
        <div
          className={`rounded-md ${flash ? 'animate-affirm-flash' : ''}`}
          onAnimationEnd={onFlashEnd}
        >
          <RuleTargetChips rule={rule} />
        </div>
      )}

      {/*
        Stated, not omitted. A rule with no target groups matches users and does
        nothing with them, which is a finding — and it is why the strip omits
        *Preview impact* here.
      */}
      {!editing && rule.groupIds.length === 0 && (
        <p className="text-sm text-neutral-500">
          This rule assigns to no groups, so it adds nobody anywhere. Its condition is evaluated and
          the result is discarded.
        </p>
      )}

      {editing && (
        <div className="space-y-(--sp-field)">
          <ul className="space-y-(--sp-inline)" aria-label={`Target groups of ${rule.name}`}>
            {collapseKept && keptCount > 0 && (
              <ListRow as="li" density="compact">
                <p className="text-sm font-semibold text-neutral-900">
                  {pluralize(keptCount, 'unchanged group')}
                </p>
                <p className="text-xs text-neutral-600">Kept as they are</p>
              </ListRow>
            )}
            {edit.rows
              .filter((row) => !(collapseKept && row.change === 'kept'))
              .map((row) => (
                <RuleTargetRow
                  key={row.group.id}
                  group={row.group}
                  change={row.change}
                  onRemove={edit.remove}
                  onRestore={edit.restore}
                  onMove={onMove}
                />
              ))}
          </ul>

          <RuleTargetPicker
            searchGroups={searchGroups}
            takenIds={edit.takenIds}
            onPick={edit.add}
          />

          <div className="flex flex-wrap items-center justify-between gap-(--sp-field) border-t border-neutral-200 pt-(--sp-field)">
            <p className="text-sm text-neutral-700" aria-live="polite">
              {edit.blockedReason
                ? blockSentence(edit.blockedReason, nextCount)
                : `Groups after this change: ${nextCount.toLocaleString()} · ${edit.added.length.toLocaleString()} added, ${edit.removed.length.toLocaleString()} removed`}
            </p>
            {staged > 0 && (
              <div className="flex items-center gap-(--sp-inline)">
                <Button variant="ghost" size="sm" onClick={edit.discard}>
                  Discard
                </Button>
                {/* Withheld, not disabled, while the draft is blocked: the
                    sentence beside it says why there is nothing to review. */}
                {!edit.blockedReason && (
                  <Button variant="secondary" size="sm" onClick={onReview}>
                    Review change
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </DetailSection>
  );
};

export default RuleTargetsEditor;
