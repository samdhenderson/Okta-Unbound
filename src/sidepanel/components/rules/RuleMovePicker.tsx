/**
 * @module sidepanel/components/rules/RuleMovePicker
 * @description The first step of moving a target group to another rule: pick
 * the destination from the rules this view already loaded.
 *
 * In memory: the candidates are `shared/rules/moveDestinations`' answer over the
 * loaded rules, the filter narrows them by name or condition as typed, and
 * nothing here sends a request. The rule the group moves off is never offered.
 * The rules left out are counted by reason — already adds the group, Broken,
 * full — so a short list never reads as the whole org.
 *
 * Each candidate is a `ListRow` chosen through a `StretchedButton` radio, with
 * its status, group count and condition. **Review move** is withheld until a
 * destination is chosen; it opens the move's confirm, which re-reads both rules
 * before anything is written.
 */
import React, { useId, useMemo, useState } from 'react';
import { Badge, Button, IconButton, Input, ListRow, Modal, StretchedButton } from '../shared';
import Icon from '../shared/Icon';
import { RuleStatusMark } from './DuplicateSetParts';
import { MAX_RULE_TARGETS } from '../../../shared/rules/ruleTargets';
import { pluralize } from '../../../shared/utils/plural';
import type { FormattedRule } from '../../../shared/types';
import type { MoveDestinations, MoveExclusion } from '../../../shared/rules/moveDestinations';
import type { TargetGroup } from '../../hooks/useRuleTargetEdit';

/** Props for {@link RuleMovePicker}. */
export interface RuleMovePickerProps {
  /** The group being moved. `null` closes the picker. */
  group: TargetGroup | null;
  /** The name of the rule the group moves off. */
  sourceName: string;
  /** The loaded rules the group can move to, and the count left out per reason. */
  destinations: MoveDestinations;
  /** Close without moving anything. */
  onClose: () => void;
  /** Open the move's confirm for the chosen destination. */
  onReview: (destination: FormattedRule) => void;
}

/** One reason's clause in the "Not offered" sentence, for `count` rules. */
function exclusionClause(reason: MoveExclusion, count: number, groupName: string): string {
  const n = count.toLocaleString();
  switch (reason) {
    case 'has-group':
      return `${n} already ${count === 1 ? 'adds' : 'add'} to ${groupName}`;
    case 'broken':
      return `${n} ${count === 1 ? 'is' : 'are'} Broken`;
    case 'full':
      return `${n} already ${count === 1 ? 'holds' : 'hold'} ${MAX_RULE_TARGETS} target groups`;
  }
}

/** The sentence naming the loaded rules left out, or `null` when none were. */
function notOfferedSentence(
  excluded: MoveDestinations['excluded'],
  groupName: string,
): string | null {
  const order: MoveExclusion[] = ['has-group', 'broken', 'full'];
  const clauses = order
    .filter((reason) => excluded[reason] > 0)
    .map((reason) => exclusionClause(reason, excluded[reason], groupName));
  if (clauses.length === 0) return null;
  const joined =
    clauses.length === 1
      ? clauses[0]
      : `${clauses.slice(0, -1).join(', ')} and ${clauses[clauses.length - 1]}`;
  return `Not offered: ${joined}.`;
}

/** One destination: a radio row with its status, group count and condition. */
const Candidate: React.FC<{ rule: FormattedRule; chosen: boolean; onChoose: () => void }> = ({
  rule,
  chosen,
  onChoose,
}) => {
  const nameId = useId();
  return (
    <ListRow density="compact" state={chosen ? 'selected' : 'default'} className="relative">
      <StretchedButton
        label={`Move to ${rule.name}`}
        checked={chosen}
        describedBy={nameId}
        onClick={onChoose}
      />
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-(--sp-inline)">
          <span id={nameId} data-row-primary className="text-sm font-semibold text-neutral-900">
            {rule.name}
          </span>
          <RuleStatusMark status={rule.status} />
          {chosen && <Badge variant="primary">Destination</Badge>}
        </div>
        <p className="truncate text-xs text-neutral-600">
          {pluralize(rule.groupIds.length, 'group')} ·{' '}
          <span className="font-mono">{rule.conditionExpression || rule.condition}</span>
        </p>
      </div>
    </ListRow>
  );
};

/** The picker's body, mounted per group so a new move starts unfiltered and unchosen. */
const PickerBody: React.FC<Omit<RuleMovePickerProps, 'group'> & { group: TargetGroup }> = ({
  group,
  sourceName,
  destinations,
  onClose,
  onReview,
}) => {
  const [query, setQuery] = useState('');
  const [chosenId, setChosenId] = useState<string | null>(null);
  const groupName = group.name ?? group.id;
  const { candidates, excluded } = destinations;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (rule) =>
        rule.name.toLowerCase().includes(q) ||
        (rule.conditionExpression || rule.condition).toLowerCase().includes(q),
    );
  }, [candidates, query]);

  // A choice the filter hides is not offered for review: what is reviewed is on screen.
  const chosen = shown.find((rule) => rule.id === chosenId) ?? null;
  const notOffered = notOfferedSentence(excluded, groupName);

  return (
    <div className="space-y-(--sp-field)">
      {candidates.length > 0 ? (
        <>
          <p className="text-sm text-neutral-700">
            Choose the rule {groupName} moves to. It leaves {sourceName}.
          </p>
          <Input
            value={query}
            onChange={setQuery}
            type="search"
            ariaLabel="Filter rules by name or condition"
            placeholder="Filter rules"
            icon={<Icon type="search" size="sm" />}
            trailingInteractive={Boolean(query)}
            trailing={
              query ? (
                <IconButton
                  label="Clear filter"
                  onClick={() => setQuery('')}
                  variant="ghost"
                  size="sm"
                >
                  <Icon type="close" size="sm" />
                </IconButton>
              ) : undefined
            }
          />
          {shown.length > 0 ? (
            <div role="radiogroup" aria-label="Destination rule" className="space-y-(--sp-inline)">
              {shown.map((rule) => (
                <Candidate
                  key={rule.id}
                  rule={rule}
                  chosen={rule.id === chosenId}
                  onChoose={() => setChosenId(rule.id)}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-neutral-600">No loaded rule matches “{query.trim()}”.</p>
          )}
        </>
      ) : (
        <p className="text-sm text-neutral-700">
          No other loaded rule can take {groupName}, so there is nowhere to move it.
        </p>
      )}

      {notOffered && <p className="text-xs text-neutral-600">{notOffered}</p>}

      <div className="flex flex-wrap justify-end gap-(--sp-field)">
        <Button variant="secondary" size="sm" onClick={onClose}>
          Cancel
        </Button>
        {/* Withheld, not disabled, until there is a destination to review. */}
        {chosen && (
          <Button variant="primary" size="sm" onClick={() => onReview(chosen)}>
            Review move
          </Button>
        )}
      </div>
    </div>
  );
};

/**
 * Pick the rule a target group moves to.
 *
 * @param props - See {@link RuleMovePickerProps}.
 */
const RuleMovePicker: React.FC<RuleMovePickerProps> = ({ group, ...rest }) => (
  <Modal
    isOpen={group !== null}
    onClose={rest.onClose}
    title={group ? `Move ${group.name ?? group.id}` : 'Move group'}
    size="sm"
  >
    {group && <PickerBody key={group.id} group={group} {...rest} />}
  </Modal>
);

export default RuleMovePicker;
