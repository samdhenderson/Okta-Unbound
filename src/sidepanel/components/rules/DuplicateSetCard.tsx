/**
 * @module sidepanel/components/rules/DuplicateSetCard
 * @description One mergeable set on the Duplicates rung: the shared condition,
 * the member rules with the kept one chosen, the kept rule's optional new name,
 * what it gains, and **Review merge**.
 *
 * The kept rule is a radio choice (`StretchedButton` `checked` inside a
 * `radiogroup`), defaulting to the active rule and then the oldest; the row says
 * why. The kept row's **Rename** reveals a pre-filled field, *Kept rule's name*,
 * through the shared `.disclose` reveal. A rename is checked as it is typed with
 * the same check the merge runs (`renameBlock`), and a name Okta would refuse
 * withholds **Review merge** and says why instead — the button is omitted, never
 * disabled.
 *
 * Nothing here writes. **Review merge** opens the `VerbRunner` confirm, which
 * re-reads the set first.
 */
import React, { useId } from 'react';
import { Button, DetailSection, Input, RawExpressionWell } from '../shared';
import type { FormattedRule } from '../../../shared/types';
import type { DuplicateSet } from '../../../shared/rules/duplicateSets';
import { MAX_RULE_NAME_LENGTH } from '../../../shared/rules/ruleTargets';
import type { SetChoice } from './useDuplicateChoices';
import { GroupNames, MemberRow } from './DuplicateSetParts';
import {
  groupCount,
  joinNames,
  keptReasonCopy,
  mergeBlockCopy,
  ruleCount,
  type GroupNameLookup,
} from './ruleMergeCopy';

/** Props for {@link DuplicateSetCard}. */
export interface DuplicateSetCardProps {
  /** The set; `kind` must be `mergeable`. */
  set: DuplicateSet;
  /** Its 1-based position on the rung — *Set 1*. */
  ordinal: number;
  /** The reader's choices for this set (`useDuplicateChoices`). */
  choice: SetChoice;
  /** Group-name lookup; an id with no name shows in mono. */
  groupName: GroupNameLookup;
  /** Whether the card starts open. */
  defaultOpen: boolean;
  /** Keep a different rule. */
  onKeep: (ruleId: string) => void;
  /** Open or close the kept rule's rename field. */
  onToggleRename: () => void;
  /** Type into the rename field. */
  onDraftChange: (draft: string) => void;
  /** Push a member rule's detail rung. */
  onViewRule: (rule: FormattedRule) => void;
  /** Open the merge confirm. Omitted when no merge can be offered from here. */
  onReviewMerge?: () => void;
}

/**
 * One mergeable set of duplicate rules.
 *
 * @param props - See {@link DuplicateSetCardProps}.
 */
const DuplicateSetCard: React.FC<DuplicateSetCardProps> = ({
  set,
  ordinal,
  choice,
  groupName,
  defaultOpen,
  onKeep,
  onToggleRename,
  onDraftChange,
  onViewRule,
  onReviewMerge,
}) => {
  const renameId = useId();
  const { keptId, readiness } = choice;
  const kept = set.rules.find((rule) => rule.id === keptId);
  const block = readiness.block;
  const isNameBlock = block === 'name-empty' || block === 'name-too-long' || block === 'name-taken';
  const blockSentence = block
    ? mergeBlockCopy(block, {
        name: choice.draft.trim(),
        unionSize: set.unionGroupIds.length,
        holder: choice.nameHolder,
      })
    : null;

  return (
    <DetailSection
      title={`Set ${ordinal} · mergeable`}
      description={`${ruleCount(set.rules.length)} → ${groupCount(set.unionGroupIds.length)}`}
      collapsible
      defaultOpen={defaultOpen}
      summary={
        <p className="text-sm text-neutral-700">{joinNames(set.rules.map((r) => r.name))}</p>
      }
    >
      <div className="space-y-(--sp-field)">
        <RawExpressionWell expression={set.expression} resolveGroupName={groupName} />
        {/* Every member shares the exclusions, or this would not be a mergeable set. */}
        <p className="text-xs text-neutral-600">
          {(set.rules[0].excludedGroupIds?.length ?? 0) +
            (set.rules[0].excludedUserIds?.length ?? 0) ===
          0
            ? 'Exclusions: none.'
            : 'Exclusions: the same in every rule.'}
        </p>

        <div role="radiogroup" aria-label="Rule to keep" className="space-y-(--sp-inline)">
          {set.rules.map((rule) => {
            const isKept = rule.id === keptId;
            return (
              <MemberRow
                key={rule.id}
                rule={rule}
                kept={isKept}
                onKeep={rule.status === 'INVALID' ? undefined : () => onKeep(rule.id)}
                onView={() => onViewRule(rule)}
                reason={
                  isKept && choice.reason ? keptReasonCopy(choice.reason, choice.rivals) : undefined
                }
                extra={
                  isKept ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={onToggleRename}
                      expanded={choice.renameOpen}
                      controls={renameId}
                    >
                      Rename
                    </Button>
                  ) : undefined
                }
              />
            );
          })}
        </div>

        {/* Mounted while closed so the reveal can animate; `inert` keeps the
            hidden field out of the tab order. */}
        <div
          id={renameId}
          className="disclose"
          data-open={choice.renameOpen}
          inert={!choice.renameOpen || undefined}
        >
          <div>
            <Input
              label="Kept rule's name"
              value={choice.draft}
              onChange={onDraftChange}
              error={choice.renameOpen && isNameBlock && blockSentence ? blockSentence : undefined}
              hint={`Saved with the merged groups, in the same request. Okta allows ${MAX_RULE_NAME_LENGTH} characters.`}
              fullWidth
            />
          </div>
        </div>

        {kept && (
          <p className="text-sm text-neutral-700">
            {readiness.gains.length > 0 ? (
              <>
                Kept rule gains: <GroupNames ids={readiness.gains} groupName={groupName} />.
              </>
            ) : (
              'The kept rule already has every target group; merging retires the others.'
            )}
          </p>
        )}

        {block && !isNameBlock && blockSentence && (
          <p className="text-sm text-danger-text">{blockSentence}</p>
        )}

        {/* Withheld rather than disabled while a merge cannot run (`docs/claims.md`). */}
        {!block && onReviewMerge && (
          <div className="flex justify-end">
            <Button variant="primary" size="sm" onClick={onReviewMerge}>
              Review merge
            </Button>
          </div>
        )}
      </div>
    </DetailSection>
  );
};

export default DuplicateSetCard;
