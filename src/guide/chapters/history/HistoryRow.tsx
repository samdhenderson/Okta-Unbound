/**
 * @module guide/chapters/history/HistoryRow
 * @description One History entry composed from shared primitives, with the helpers that word its age, label, details and Undo eligibility.
 * @see docs/guide.md
 */
import React, { useId } from 'react';
import { Badge, Button, IconButton, ListRow } from '../../../sidepanel/components/shared';
import Icon from '../../../sidepanel/components/shared/Icon';
import type { ActionType, UndoAction } from '../../../shared/undoTypes';
import { pluralNoun } from '../../../shared/utils/plural';

/**
 * How long ago an entry happened, worded the way the panel words it
 * (`formatActionTime`, which the frame rule keeps this file from importing
 * because that module also reads `chrome.storage`). Every branch is carried
 * over, singulars included, so a fixture moved to a different age still reads
 * the way the panel would read it.
 */
function ageOf(action: UndoAction): string {
  const seconds = Math.floor((Date.now() - action.timestamp) / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 60) return 'just now';
  if (minutes < 60) return `${minutes} ${pluralNoun(minutes, 'minute')} ago`;
  if (hours < 24) return `${hours} ${pluralNoun(hours, 'hour')} ago`;
  return `${days} ${pluralNoun(days, 'day')} ago`;
}

/** The panel's name for each kind of write, as `AuditLogRow` labels it. */
const TYPE_LABEL: Partial<Record<ActionType, string>> = {
  ADD_USER_TO_GROUP: 'User Addition',
  REMOVE_USER_FROM_GROUP: 'User Removal',
  UPDATE_USER_PROFILE: 'Profile Updated',
};

/**
 * Why an entry offers no Undo, in the panel's own sentences (`useUndoAction`'s
 * `NOT_UNDOABLE`, which the frame rule keeps this file from importing: that
 * module reaches the API facade). Each reason names what re-doing the write
 * would actually cost, rather than repeating the rule.
 */
const NO_UNDO_REASON: Partial<Record<ActionType, string>> = {
  ADD_USER_TO_GROUP:
    'Group additions cannot be undone here. Removing the user again could strip access a rule has ' +
    'since granted independently.',
  REMOVE_USER_FROM_GROUP:
    'Group removals cannot be undone here. Re-adding the user would record a direct membership, ' +
    'which is not necessarily how they held the group before.',
};

/** The eligibility rule, in the panel's words: only a captured profile write can be restored. */
function whyNoUndo(action: UndoAction): string | null {
  if (action.metadata.type === 'UPDATE_USER_PROFILE') return null;
  return (
    NO_UNDO_REASON[action.type] ??
    'This write cannot be undone here. Putting it back would be a new operation of its own rather than a restore.'
  );
}

/** The label/value rows behind an entry, in the order the panel shows them. */
function detailRows(action: UndoAction): Array<[string, string]> {
  const metadata = action.metadata;
  if (metadata.type === 'ADD_USER_TO_GROUP' || metadata.type === 'REMOVE_USER_FROM_GROUP') {
    return [
      ['User', `${metadata.userName} (${metadata.userEmail})`],
      ['Group', metadata.groupName],
      ['User ID', metadata.userId],
      ['Group ID', metadata.groupId],
    ];
  }
  if (metadata.type === 'UPDATE_USER_PROFILE') {
    return [
      ['User', `${metadata.userName} (${metadata.userLogin})`],
      ['User ID', metadata.userId],
    ];
  }
  return [];
}

interface HistoryRowProps {
  action: UndoAction;
  isExpanded: boolean;
  onToggle: (actionId: string) => void;
  onUndo?: (action: UndoAction) => void;
}

/**
 * One History entry, composed from shared primitives with the same data the
 * panel's row takes.
 *
 * TODO(frame): this should be `sidepanel/components/AuditLogRow`. It cannot
 * be yet: the row imports `formatActionTime` from `shared/undoManager`, and
 * that module also reads `chrome.storage`, so the frame rule refuses the chain.
 * Moving `formatActionTime` to a pure module frees the real row for this frame.
 */
const HistoryRow: React.FC<HistoryRowProps> = ({ action, isExpanded, onToggle, onUndo }) => {
  const disclosureId = useId();
  const reason = whyNoUndo(action);
  const metadata = action.metadata;

  return (
    <ListRow
      density="compact"
      body={
        <div
          id={disclosureId}
          className="disclose"
          data-open={isExpanded}
          inert={!isExpanded || undefined}
        >
          <div>
            {/* The cascade class comes and goes with the disclosure, so the
                rows rise in each time the entry opens and reset when it closes.
                Under reduced motion the shared freeze shortens each rise to
                a frame. */}
            <div
              className={`space-y-2 border-t border-neutral-200 px-(--sp-row-x) pb-(--sp-row-y) pt-2 ${isExpanded ? 'rise-in-stagger' : ''}`}
            >
              {detailRows(action).map(([label, value]) => (
                <div key={label} className="flex gap-2 text-sm">
                  <span className="min-w-25 font-medium text-neutral-600">{label}:</span>
                  <span className="break-words text-neutral-900">{value}</span>
                </div>
              ))}
              {metadata.type === 'UPDATE_USER_PROFILE' && (
                <ul className="space-y-1">
                  {metadata.changes.map((change) => (
                    <li key={change.name} className="text-sm">
                      <span className="font-medium text-neutral-600">{change.label}:</span>{' '}
                      <span className="break-words text-neutral-900">
                        {change.beforeDisplay}
                        <span aria-hidden="true"> {'→'} </span>
                        <span className="sr-only"> changed to </span>
                        {change.afterDisplay}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {reason !== null && <p className="text-xs text-pretty text-neutral-600">{reason}</p>}
            </div>
          </div>
        </div>
      }
    >
      <div className="flex items-center gap-(--sp-inline)">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-neutral-900">{action.description}</p>
          <div className="mt-1 flex flex-wrap items-center gap-(--sp-inline)">
            <Badge>{TYPE_LABEL[action.type]}</Badge>
            <span className="text-xs text-neutral-500">{ageOf(action)}</span>
          </div>
        </div>
        {reason === null && onUndo && (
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
            className={`transition-transform duration-(--dur-quick) ease-(--ease-standard) ${isExpanded ? 'rotate-90' : ''}`}
          />
        </IconButton>
      </div>
    </ListRow>
  );
};

export default HistoryRow;
