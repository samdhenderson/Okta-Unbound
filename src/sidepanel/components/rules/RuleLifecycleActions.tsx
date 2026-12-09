/**
 * @module sidepanel/components/rules/RuleLifecycleActions
 * @description The rule strip's disclosure tier: the verbs that change what the rule does to real
 * memberships, and the confirm each one asks for.
 *
 * @remarks
 * - It is the `UserLifecycleActions` shape, applied to a rule. All state lives in the tab
 *   (`useRuleLifecycle`, `useRuleImpact`).
 * - Both lifecycle verbs change what Okta does to real memberships, so both sit behind a confirm,
 *   with the documented consequence beside the control. Okta does not document what deactivating
 *   does to existing members, so no copy here claims they stay or go (`docs/claims.md`).
 * - Deactivate keeps its existing gate. `RuleImpactModal` already names the actual blast radius
 *   before the write, so a generic `Modal` in front of it would be two confirms for one verb.
 * - This component issues nothing and logs nothing.
 */
import React from 'react';
import { Button, Eyebrow, Modal } from '../shared';
import type { FormattedRule } from '../../../shared/types';

/** Props for {@link RuleLifecycleActions}. */
export interface RuleLifecycleActionsProps {
  /** The rule these verbs act on. */
  rule: FormattedRule;
  /** True while a confirmed write is in flight (disables the triggers). */
  isLifecycleLoading?: boolean;
  /**
   * Whether the activation confirm is armed. Owned by the tab, and transient, so
   * the modal cannot outlive the rung.
   */
  isConfirmingActivate: boolean;
  /** Arm the activation confirm. */
  onRequestActivate: () => void;
  /** Dismiss the activation confirm without writing. */
  onCancelActivate: () => void;
  /** Run the armed activation. */
  onConfirmActivate: () => void;
  /**
   * Request deactivation. Opens `RuleImpactModal` in its gating mode, which is this
   * verb's confirm, so there is no second dialog in this component for it.
   */
  onRequestDeactivate: () => void;
}

/** How many groups this rule feeds, said in words, for the consequence sentences. */
const targetPhrase = (rule: FormattedRule): string => {
  const n = rule.groupIds.length;
  if (n === 0) return 'no groups';
  return n === 1 ? '1 group' : `${n} groups`;
};

/** The tier body: the lifecycle verb valid for this rule's status, and the activation confirm. */
const RuleLifecycleActions: React.FC<RuleLifecycleActionsProps> = ({
  rule,
  isLifecycleLoading = false,
  isConfirmingActivate,
  onRequestActivate,
  onCancelActivate,
  onConfirmActivate,
  onRequestDeactivate,
}) => {
  const isActive = rule.status === 'ACTIVE';

  return (
    <>
      <div className="space-y-(--sp-field)">
        <div className="flex items-center justify-between gap-2">
          <Eyebrow>Rule state</Eyebrow>
          {/*
            Stated once for the band, as on the user rung. Repeating it per button
            would read as a warning about one verb rather than a property of all.
          */}
          <span className="text-xs text-neutral-600">Each asks to confirm</span>
        </div>

        {/*
          The lifecycle verb, alone on its row, with what it costs beside it.
          Only one of the two is ever offered — the other is not a thing you can
          do to a rule in this state, and a disabled button offering it would be
          a control with no path to firing.
        */}
        <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
          <span className="text-xs text-danger-text">
            {isActive
              ? 'Stops the rule assigning users. Only inactive rules can be edited.'
              : `Adds every matching user to ${targetPhrase(rule)}. Active rules can’t be edited.`}
          </span>
          {isActive ? (
            <Button
              variant="danger"
              size="sm"
              icon="pause"
              disabled={isLifecycleLoading}
              onClick={onRequestDeactivate}
            >
              Deactivate rule
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              icon="bolt"
              disabled={isLifecycleLoading}
              onClick={onRequestActivate}
            >
              Activate rule
            </Button>
          )}
        </div>
      </div>

      {/*
        Activation's confirm. Deactivation has no modal here on purpose: it opens
        `RuleImpactModal`, which names who is affected instead of describing it.
      */}
      <Modal
        isOpen={isConfirmingActivate}
        onClose={onCancelActivate}
        title="Activate rule"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={onCancelActivate}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={onConfirmActivate}>
              Activate
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-700">
          <span className="font-semibold">{rule.name}</span> will start adding every user its
          condition matches to {targetPhrase(rule)}.
        </p>
        <p className="mt-2 text-sm text-neutral-700">Only inactive rules can be edited.</p>
      </Modal>
    </>
  );
};

export default RuleLifecycleActions;
