/**
 * @module sidepanel/components/rules/builder/RuleBuilderActionBar
 * @description The builder rung's verb strip: save the condition, or create the rule,
 * copy the expression, step the draft's edits back and forward, and discard the draft.
 *
 * Follows `UserActionBar`'s reference shape: the subject plus one callback per verb
 * in, the `ActionDescriptor[]` out, and no disclosure button of its own — `ActionBar`
 * owns **More**. A verb whose callback is absent is **omitted**, never disabled: the
 * rung's save gate (`ruleBuilderSave.builderSaveGate`) decides what is offered and the
 * rung states once why the rest is not.
 *
 * Every verb this rung offers in any state, and where each lands
 * (`docs/action-bars.md`):
 *
 * - **Save** — object: the rule. Opens the confirm, then writes; undo is offered from
 *   the results. Row, `primary`.
 * - **Save & activate** — object: the rule. Activation adds everyone who matches and
 *   deactivating again removes no one, so there is no symmetric undo. Tier.
 * - **Create** — object: the new rule. Opens the confirm; Okta creates it inactive, so
 *   it adds no one yet. Row, `primary`.
 * - **Create & activate** — the same asymmetry as Save & activate. Tier.
 * - **Copy expression** — object: the text. Writes nothing. Row, `secondary`. Omitted
 *   while there is no text to copy.
 * - **Undo edit** / **Redo edit** — object: the draft's text. Each steps one entry of
 *   the draft's history, and the other undoes it, so each is reversible: no confirm.
 *   Row, `secondary`; each is omitted while there is no entry to step to.
 * - **Discard draft** — object: the draft (condition, name and groups). It drops the
 *   draft and its history with no symmetric undo, so it sits behind **More** and opens
 *   a confirm `Modal` that states what is dropped. Omitted when there is no draft.
 *
 * Save and Create never coexist (one subject is a rule or it is new), so the strip has
 * at most one `primary`; with neither offered it has none, and Copy stays `secondary`
 * rather than being promoted into the slot. The two "& activate" verbs change the
 * rule's state with no symmetric undo, so they start behind **More**, and their
 * confirm (the verb's own preflight) states that the rule is turned on.
 */
import React, { useState } from 'react';
import { ActionBar, Button, Modal, type ActionDescriptor } from '../../shared';
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard';
import type { FormattedRule } from '../../../../shared/types';

/** Props for {@link RuleBuilderActionBar}. */
export interface RuleBuilderActionBarProps {
  /** The rule being edited; `null` for a new rule. Names the strip. */
  rule: Pick<FormattedRule, 'name'> | null;
  /** The editor's text, read at press time by **Copy expression**. */
  getExpression: () => string;
  /** Whether there is any text to copy. With none, **Copy expression** is omitted. */
  canCopy: boolean;
  /** Open the save confirm. Omitted while Save is not offered. */
  onSave?: () => void;
  /** Open the save confirm with activation. Omitted unless the rule is inactive and Save is offered. */
  onSaveAndActivate?: () => void;
  /** Open the create confirm. Omitted while Create is not offered. */
  onCreate?: () => void;
  /** Open the create confirm with activation. Omitted while Create is not offered. */
  onCreateAndActivate?: () => void;
  /** Step the draft back one edit. Omitted while there is no earlier edit. */
  onUndo?: () => void;
  /** Step the draft forward one edit. Omitted while no edit has been undone. */
  onRedo?: () => void;
  /** Drop the draft, after the confirm. Omitted when there is no draft. */
  onDiscard?: () => void;
  /** Whether a save or create is in flight; the leading verb shows it. */
  isRunning?: boolean;
  /** Pin the strip below the header. Defaults to `true`; pass `false` in a story. */
  sticky?: boolean;
}

/**
 * The builder rung's action strip.
 *
 * @example
 * ```tsx
 * <RuleBuilderActionBar
 *   rule={rule}
 *   getExpression={() => source}
 *   canCopy={source !== ''}
 *   onSave={saving.save}
 * />
 * ```
 */
const RuleBuilderActionBar: React.FC<RuleBuilderActionBarProps> = ({
  rule,
  getExpression,
  canCopy,
  onSave,
  onSaveAndActivate,
  onCreate,
  onCreateAndActivate,
  onUndo,
  onRedo,
  onDiscard,
  isRunning = false,
  sticky = true,
}) => {
  const { copied, copy } = useCopyToClipboard();
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  // Declaration order is reading order and overflow order: the write leads and is
  // pinned; Copy overflows first; the "& activate" verbs never reach the row.
  const actions: ActionDescriptor[] = [
    ...(onSave
      ? [
          {
            id: 'save-condition',
            label: 'Save',
            icon: 'check',
            variant: 'primary',
            onClick: onSave,
            loading: isRunning,
            title: 'Review the change, then save it to this rule. Undo is offered afterwards.',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(onCreate
      ? [
          {
            id: 'create-rule',
            label: 'Create',
            icon: 'plus',
            variant: 'primary',
            onClick: onCreate,
            loading: isRunning,
            title: 'Review, then create this rule. Okta creates it inactive: it adds no one yet.',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(canCopy
      ? [
          {
            id: 'copy-expression',
            label: copied ? 'Copied' : 'Copy expression',
            icon: copied ? 'clipboard-check' : 'clipboard',
            variant: 'secondary',
            onClick: () => copy(getExpression()),
            title: 'Copy the condition exactly as written. Writes nothing.',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(onUndo
      ? [
          {
            id: 'undo-edit',
            label: 'Undo edit',
            variant: 'secondary',
            onClick: onUndo,
            title: 'Step the condition back one edit. Redo edit brings it back.',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(onRedo
      ? [
          {
            id: 'redo-edit',
            label: 'Redo edit',
            variant: 'secondary',
            onClick: onRedo,
            title: 'Bring back the edit Undo edit stepped over.',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(onSaveAndActivate
      ? [
          {
            id: 'save-and-activate',
            label: 'Save & activate',
            icon: 'bolt',
            priority: 'tier',
            onClick: onSaveAndActivate,
            title:
              'Save, then turn the rule on. Turning it on adds everyone who matches; deactivating it again removes no one.',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(onCreateAndActivate
      ? [
          {
            id: 'create-and-activate',
            label: 'Create & activate',
            icon: 'bolt',
            priority: 'tier',
            onClick: onCreateAndActivate,
            title:
              'Create the rule and turn it on. Turning it on adds everyone who matches; deactivating it again removes no one.',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(onDiscard
      ? [
          {
            id: 'discard-draft',
            label: 'Discard draft',
            icon: 'trash',
            priority: 'tier',
            onClick: () => setConfirmingDiscard(true),
            title: 'Drop this draft and its edit history. Asks first.',
          } satisfies ActionDescriptor,
        ]
      : []),
  ];

  return (
    <>
      <ActionBar
        ariaLabel={rule ? `Actions for ${rule.name}` : 'Actions for the new rule'}
        sticky={sticky}
        actions={actions}
        testId="rule-builder-action-bar"
      />
      <Modal
        isOpen={confirmingDiscard}
        onClose={() => setConfirmingDiscard(false)}
        title="Discard draft"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmingDiscard(false)}>
              Keep draft
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setConfirmingDiscard(false);
                onDiscard?.();
              }}
            >
              Discard draft
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-700">
          {rule
            ? 'This drops every unsaved change to the condition, the name and the target groups, and its edit history. The rule goes back to what Okta holds. This cannot be undone.'
            : 'This drops the new rule’s condition, name and target groups, and its edit history. Nothing has been created in Okta. This cannot be undone.'}
        </p>
      </Modal>
    </>
  );
};

export default RuleBuilderActionBar;
