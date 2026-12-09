/**
 * @module sidepanel/components/AuditLogRow
 * @description One entry in the action history: what happened, when, and for a profile write
 * the way back.
 *
 * @remarks
 * - Shared `ListRow` owns the card and its `body` slot holds the disclosure. An `IconButton`
 *   carries `aria-expanded` and `aria-controls`.
 * - Every row states its reversibility on the row: an **Undo** button when
 *   {@link AuditLogRowProps.undoability} says the entry can be undone, otherwise
 *   "Not undoable · <short reason>" from the entry's typed reason code (`shared/reversibility`),
 *   never a disabled control. The full sentence sits in the expanded body.
 * - Group, rule, user and attribute names and values in this metadata are tenant PII, rendered
 *   through React's escaping. This component logs nothing.
 */
import React, { useId } from 'react';
import { Badge, Button, IconButton, ListRow } from './shared';
import Icon from './shared/Icon';
import RuleDefinitionChange from './RuleDefinitionChange';
import { formatActionTime } from '../../shared/undoManager';
import { isMergeRulesMetadata } from '../../shared/undoTypes';
import type { ActionType, CapturedAttribute, UndoAction } from '../../shared/undoTypes';
import type { UseUndoActionReturn } from '../hooks/useUndoAction';
import { NOT_UNDOABLE_TEXT } from '../../shared/reversibility';

/**
 * The human name of each action type. A `Record`, not a `switch` with a `default:`,
 * so a newly added action type is a type error rather than a silent "Action".
 */
const TYPE_LABEL: Record<ActionType, string> = {
  REMOVE_USER_FROM_GROUP: 'User Removal',
  ADD_USER_TO_GROUP: 'User Addition',
  BULK_REMOVE_USERS_FROM_GROUP: 'Bulk Removal',
  BULK_ADD_USERS_TO_GROUP: 'Bulk Addition',
  ACTIVATE_RULE: 'Rule Activated',
  DEACTIVATE_RULE: 'Rule Deactivated',
  CONSOLIDATE_RULE: 'Rules Merged',
  UPDATE_RULE_TARGETS: 'Rule Groups Edited',
  UPDATE_RULE_CONDITION: 'Rule Condition Edited',
  UPDATE_USER_PROFILE: 'Profile Updated',
  BULK_UPDATE_USER_PROFILE: 'Profiles Updated',
  CHANGE_USER_PASSWORD: 'Password Changed',
};

/** The outcome mark a non-completed entry wears, if any. */
const STATUS_BADGE: Partial<
  Record<UndoAction['status'], { label: string; variant: 'info' | 'warning' | 'danger' }>
> = {
  undone: { label: 'Undone', variant: 'info' },
  // "Outcome unknown", never "Partial": the write may have applied in full. The
  // one thing we can state is that nobody confirmed it.
  partial: { label: 'Outcome unknown', variant: 'warning' },
  failed: { label: 'Failed', variant: 'danger' },
};

/** Props for {@link AuditLogRow}. */
export interface AuditLogRowProps {
  /** The history entry this row is about. */
  action: UndoAction;
  /** Whether the disclosure is open. Owned by the list, so a refresh cannot close a row. */
  isExpanded: boolean;
  /** Toggles this row's disclosure, by action id. */
  onToggle: (actionId: string) => void;
  /**
   * Opens the undo confirmation for this entry. Omitted, no Undo button is
   * rendered at all: a surface that cannot undo does not offer to.
   */
  onUndo?: (action: UndoAction) => void;
  /**
   * The pure eligibility test from `useUndoAction`. The row asks rather than
   * deciding: the rules for what can be undone live with the executor.
   */
  undoability: UseUndoActionReturn['undoability'];
  /**
   * Reopens the run's kept outcome. Offered only on an entry that carries one
   * (`UndoAction.outcome`); omitted, no control renders.
   */
  onOpenOutcome?: (action: UndoAction) => void;
}

/** A label/value pair in the expanded body. */
const DetailRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex gap-2 text-sm">
    <span className="min-w-25 font-medium text-neutral-600">{label}:</span>
    <span className="break-words text-neutral-900">{value}</span>
  </div>
);

/**
 * The label/value rows for one entry, in display order.
 *
 * @returns `UPDATE_USER_PROFILE` contributes only the *who*; its per-attribute diff
 * renders separately, since it is a list rather than a pair.
 */
function detailRows(action: UndoAction): Array<[string, string]> {
  const metadata = action.metadata;
  const rows: Array<[string, string]> = [];

  if (metadata.type === 'REMOVE_USER_FROM_GROUP' || metadata.type === 'ADD_USER_TO_GROUP') {
    rows.push(['User', `${metadata.userName} (${metadata.userEmail})`]);
    rows.push(['Group', metadata.groupName]);
    rows.push(['User ID', metadata.userId]);
    rows.push(['Group ID', metadata.groupId]);
  } else if (
    metadata.type === 'BULK_REMOVE_USERS_FROM_GROUP' ||
    metadata.type === 'BULK_ADD_USERS_TO_GROUP'
  ) {
    rows.push(['Group', metadata.groupName]);
    rows.push(['Users affected', String(metadata.users.length)]);
    rows.push(['Group ID', metadata.groupId]);
    if (metadata.type === 'BULK_REMOVE_USERS_FROM_GROUP' && metadata.operationType) {
      rows.push(['Operation', metadata.operationType]);
    }
  } else if (metadata.type === 'ACTIVATE_RULE' || metadata.type === 'DEACTIVATE_RULE') {
    rows.push(['Rule', metadata.ruleName]);
    rows.push(['Rule ID', metadata.ruleId]);
  } else if (metadata.type === 'CONSOLIDATE_RULE' && isMergeRulesMetadata(metadata)) {
    rows.push(['Kept rule', metadata.after.name]);
    rows.push(['Kept rule ID', metadata.keptRuleId]);
    if (metadata.before.name !== metadata.after.name) {
      rows.push(['Renamed', `${metadata.before.name} → ${metadata.after.name}`]);
    }
    rows.push([
      'Target groups',
      `${metadata.before.groupIds.length} → ${metadata.after.groupIds.length}`,
    ]);
    if (metadata.retiredRules.length > 0) {
      rows.push(['Rules retired', metadata.retiredRules.map((rule) => rule.name).join(', ')]);
    }
    if (metadata.unretiredRules && metadata.unretiredRules.length > 0) {
      // Absent when there were none: an empty "Not retired" row would read as a finding.
      rows.push(['Not retired', metadata.unretiredRules.map((rule) => rule.name).join(', ')]);
    }
  } else if (metadata.type === 'CONSOLIDATE_RULE') {
    rows.push(['New rule', metadata.createdRuleName]);
    rows.push(['New rule ID', metadata.createdRuleId]);
    rows.push(['Target groups', String(metadata.createdGroupIds.length)]);
    rows.push(['Rules retired', metadata.retiredRules.map((rule) => rule.name).join(', ')]);
  } else if (metadata.type === 'UPDATE_RULE_TARGETS') {
    rows.push(['Rule', metadata.after.name]);
    rows.push(['Rule ID', metadata.ruleId]);
    if (metadata.before.name !== metadata.after.name) {
      rows.push(['Renamed', `${metadata.before.name} → ${metadata.after.name}`]);
    }
    rows.push([
      'Target groups',
      `${metadata.before.groupIds.length} → ${metadata.after.groupIds.length}`,
    ]);
  } else if (metadata.type === 'UPDATE_RULE_CONDITION') {
    // Name, groups and condition changes render as a list of their own below.
    rows.push(['Rule', metadata.after.name]);
    rows.push(['Rule ID', metadata.ruleId]);
  } else if (metadata.type === 'BULK_UPDATE_USER_PROFILE') {
    // A bulk entry names no one. It keeps ids and prior values only — the
    // cohort can reach a hundred people and `chrome.storage` is plaintext, so
    // the logins are deliberately not there to render (`docs/security.md`).
    rows.push(['Attribute', metadata.attributeLabel]);
    rows.push(['Users affected', String(metadata.users.length)]);
    if (metadata.unconfirmedUserIds.length > 0) {
      // Absent when there were none: a `0` here would read as a finding.
      rows.push(['Unconfirmed', String(metadata.unconfirmedUserIds.length)]);
    }
  } else {
    rows.push(['User', `${metadata.userName} (${metadata.userLogin})`]);
    rows.push(['User ID', metadata.userId]);
  }

  return rows;
}

/** One `before → after` line, or a note that the prior value was never captured. */
const ChangeRow: React.FC<{ change: CapturedAttribute }> = ({ change }) => (
  <li className="text-sm">
    <span className="font-medium text-neutral-600">{change.label}:</span>{' '}
    {change.restorable ? (
      <span className="break-words text-neutral-900">
        {change.beforeDisplay === '' ? (
          <em className="text-neutral-500">empty</em>
        ) : (
          change.beforeDisplay
        )}
        <span aria-hidden="true"> → </span>
        <span className="sr-only"> changed to </span>
        {change.afterDisplay === '' ? (
          <em className="text-neutral-500">empty</em>
        ) : (
          change.afterDisplay
        )}
      </span>
    ) : change.afterDisplay === undefined ? (
      <span className="text-xs text-neutral-600">
        changed (neither value kept: the new value is too large)
      </span>
    ) : (
      <span className="break-words text-neutral-900">
        {change.afterDisplay === '' ? (
          <em className="text-neutral-500">empty</em>
        ) : (
          change.afterDisplay
        )}{' '}
        <span className="text-xs text-neutral-600">(previous value not captured)</span>
      </span>
    )}
  </li>
);

/**
 * One row of the action history: description, type, time, and a disclosure
 * holding the per-type detail.
 */
const AuditLogRow: React.FC<AuditLogRowProps> = ({
  action,
  isExpanded,
  onToggle,
  onUndo,
  undoability,
  onOpenOutcome,
}) => {
  // `useId`, not the action id: a DOM id built from stored data is a selector
  // waiting to break, and React already hands out a unique one.
  const disclosureId = useId();
  const verdict = undoability(action);
  const statusBadge = STATUS_BADGE[action.status];
  const metadata = action.metadata;

  return (
    <ListRow
      density="row"
      dataAttributes={{ 'data-action-id': action.id }}
      body={
        // `.disclose` animates `grid-template-rows` 0fr → 1fr with no JS
        // measurement; `inert` keeps the closed body out of the tab order.
        <div
          id={disclosureId}
          className="disclose"
          data-open={isExpanded}
          inert={!isExpanded || undefined}
        >
          <div>
            <div className="space-y-2 border-t border-neutral-200 px-(--sp-row-x) pb-(--sp-row-y) pt-2">
              {detailRows(action).map(([label, value]) => (
                <DetailRow key={label} label={label} value={value} />
              ))}

              {metadata.type === 'UPDATE_USER_PROFILE' && (
                <ul className="space-y-1">
                  {metadata.changes.map((change) => (
                    <ChangeRow key={change.name} change={change} />
                  ))}
                </ul>
              )}

              {metadata.type === 'UPDATE_RULE_CONDITION' && (
                <RuleDefinitionChange from={metadata.before} to={metadata.after} direction="edit" />
              )}

              {/* Why there is no Undo button: a disabled control says "not now"
                  where this has to say "not ever, and here is why". */}
              {!verdict.undoable && (
                <p className="text-xs text-pretty text-neutral-600">
                  {NOT_UNDOABLE_TEXT[verdict.code].long}
                </p>
              )}
            </div>
          </div>
        </div>
      }
    >
      <div className="flex items-center gap-(--sp-inline)">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 break-words text-sm font-semibold text-neutral-900">
            {action.description}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-(--sp-inline)">
            <Badge>{TYPE_LABEL[action.type]}</Badge>
            {statusBadge && <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>}
            <span className="text-xs text-neutral-600">{formatActionTime(action.timestamp)}</span>
          </div>
          {/* On the row, not behind the chevron: whether there is a way back is the
              first thing a reader of History needs from each entry. */}
          {!verdict.undoable && (
            <p className="mt-1 text-xs text-neutral-600">
              Not undoable · {NOT_UNDOABLE_TEXT[verdict.code].short}
            </p>
          )}
        </div>

        {action.outcome && onOpenOutcome && (
          <Button
            variant="secondary"
            size="sm"
            className="shrink-0"
            ariaLabel={`Open the outcome of ${action.description}`}
            onClick={() => onOpenOutcome(action)}
          >
            Outcome
          </Button>
        )}

        {verdict.undoable && onUndo && (
          <Button size="sm" className="shrink-0" onClick={() => onUndo(action)}>
            Undo
          </Button>
        )}

        <IconButton
          label={`${isExpanded ? 'Hide' : 'Show'} details for ${action.description}`}
          variant="ghost"
          size="sm"
          expanded={isExpanded}
          controls={disclosureId}
          className="shrink-0"
          onClick={() => onToggle(action.id)}
        >
          <Icon
            type="chevron-right"
            size="sm"
            className={`transition-transform duration-(--dur-quick) ${isExpanded ? 'rotate-90' : ''}`}
          />
        </IconButton>
      </div>
    </ListRow>
  );
};

export default AuditLogRow;
