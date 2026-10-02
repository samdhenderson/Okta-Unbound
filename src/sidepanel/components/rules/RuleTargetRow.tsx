/**
 * @module sidepanel/components/rules/RuleTargetRow
 * @description One target group in the rule card's edit mode: kept, staged to
 * add, or staged to remove — and the controls that change which.
 *
 * The box is `ListRow`'s, toned for a staged change (`added` / `removed`), so
 * the fill and border are the primitive's and never repainted here. A tone is
 * paint only; the `Added` / `Removed` badge is what says it, and a removed row
 * strikes through its name (`data-row-primary`) while its badge, consequence
 * line and **Undo** stay legible.
 *
 * Added and removed rows carry what the change does to people, from
 * `shared/rules/ruleTargetFacts` — the removal line holds both pending-fact
 * variants and picks one from the constant.
 */
import React from 'react';
import { Badge, Button, IconButton, ListRow } from '../shared';
import Icon from '../shared/Icon';
import { additionConsequence, removalConsequence } from '../../../shared/rules/ruleTargetFacts';
import type { TargetGroup, TargetRowChange } from '../../hooks/useRuleTargetEdit';

/** Props for {@link RuleTargetRow}. */
export interface RuleTargetRowProps {
  /** The group this row shows. */
  group: TargetGroup;
  /** Where it stands in the draft. */
  change: TargetRowChange;
  /** Stage a removal, or unstage an addition. */
  onRemove: (groupId: string) => void;
  /** Put a staged removal back. */
  onRestore: (groupId: string) => void;
  /**
   * Move this group to another rule. Omitted, the control is absent — the move
   * flow is not wired yet, and a control with nothing behind it is not shipped.
   */
  onMove?: (group: TargetGroup) => void;
}

/** What the row's name reads as. An unnamed group is said to be unnamed, never shown as its id. */
function displayName(group: TargetGroup): string {
  if (group.name) return group.name;
  return group.missing ? 'Group no longer exists' : 'Group name not loaded';
}

/**
 * One target-group row in edit mode.
 *
 * @param props - See {@link RuleTargetRowProps}.
 */
const RuleTargetRow: React.FC<RuleTargetRowProps> = ({
  group,
  change,
  onRemove,
  onRestore,
  onMove,
}) => {
  const name = displayName(group);
  // The control's name needs the group's identity even when no name was loaded.
  const spoken = group.name ?? group.id;
  const consequence =
    change === 'added'
      ? additionConsequence(name)
      : change === 'removed'
        ? removalConsequence(name)
        : null;

  return (
    <ListRow
      as="li"
      density="compact"
      tone={change === 'kept' ? undefined : change}
      className={change === 'added' ? 'animate-rise-in' : undefined}
    >
      <div className="flex items-start gap-(--sp-inline)">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-(--sp-inline)">
            <span
              data-row-primary
              className={`truncate text-sm font-semibold ${group.name ? 'text-neutral-900' : 'text-neutral-600'}`}
            >
              {name}
            </span>
            {change === 'added' && <Badge variant="success">Added</Badge>}
            {change === 'removed' && <Badge variant="danger">Removed</Badge>}
            {group.missing && change === 'kept' && (
              <Icon type="alert" size="xs" className="text-warning-text" />
            )}
          </div>
          {/* An unnamed or deleted group is identified by its id — the one thing known. */}
          {!group.name && <p className="font-mono text-xs text-neutral-600">{group.id}</p>}
          {consequence && <p className="mt-0.5 text-xs text-neutral-700">{consequence}</p>}
        </div>

        {change === 'removed' ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => onRestore(group.id)}
            ariaLabel={`Undo removing ${spoken}`}
          >
            Undo
          </Button>
        ) : (
          <div className="flex shrink-0 items-center">
            {onMove && change === 'kept' && (
              <IconButton
                label={`Move ${spoken} to another rule…`}
                variant="ghost"
                size="sm"
                onClick={() => onMove(group)}
              >
                <Icon type="handoff" size="sm" />
              </IconButton>
            )}
            <IconButton
              label={change === 'added' ? `Don’t add ${spoken}` : `Remove ${spoken} from this rule`}
              variant="ghost"
              size="sm"
              onClick={() => onRemove(group.id)}
            >
              <Icon type="close" size="sm" />
            </IconButton>
          </div>
        )}
      </div>
    </ListRow>
  );
};

export default RuleTargetRow;
