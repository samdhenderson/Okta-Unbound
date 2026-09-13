/**
 * @module sidepanel/components/rules/RuleLifecycleActions
 * @description The rule strip's disclosure tier: the verbs that change what the
 * rule does to real memberships, and the confirm each one asks for.
 *
 * The `UserLifecycleActions` shape, applied to a rule. All state lives in the
 * tab (`useRuleLifecycle`, `useRuleConsolidation`, `useRuleImpact`).
 *
 * Both lifecycle verbs are in the tier because **deactivating a rule removes
 * nobody** (D-052): Okta's rule engine only ever adds, so activating writes
 * memberships into every target group and deactivating later leaves those people
 * unattributed and indistinguishable from a manual add. Neither press undoes the
 * other, so both sit behind a confirm with what they cost stated beside the
 * control.
 *
 * **Deactivate keeps its existing gate rather than gaining a second one.**
 * `RuleImpactModal` already names the actual blast radius before the write, so a
 * generic `Modal` in front of it would be two confirms for one verb.
 *
 * *Add target group* opens the consolidation wizard and still belongs in the
 * tier: a wizard in front of a verb does not move that verb into the row, and
 * what this one does is create a replacement rule and retire the original.
 *
 * This component issues nothing and logs nothing.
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
   * verb's confirm — so there is no second dialog in this component for it.
   */
  onRequestDeactivate: () => void;
  /** Start the "add a target group" consolidation wizard. Omitted when not wired. */
  onAddTargetGroup?: () => void;
}

/** How many groups this rule feeds, said in words, for the consequence sentences. */
const targetPhrase = (rule: FormattedRule): string => {
  const n = rule.groupIds.length;
  if (n === 0) return 'no groups';
  return n === 1 ? '1 group' : `${n} groups`;
};

/**
 * The tier body: the lifecycle verb valid for this rule's status, the consolidation
 * entry point, and the activation confirm.
 *
 * @param props - See {@link RuleLifecycleActionsProps}.
 */
const RuleLifecycleActions: React.FC<RuleLifecycleActionsProps> = ({
  rule,
  isLifecycleLoading = false,
  isConfirmingActivate,
  onRequestActivate,
  onCancelActivate,
  onConfirmActivate,
  onRequestDeactivate,
  onAddTargetGroup,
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

        {onAddTargetGroup && (
          <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
            <span className="text-xs text-neutral-600">
              Creates a replacement rule and retires this one
            </span>
            <Button
              variant="secondary"
              size="sm"
              icon="plus"
              disabled={isLifecycleLoading}
              onClick={onAddTargetGroup}
            >
              Add target group
            </Button>
          </div>
        )}

        {onAddTargetGroup && <div className="h-px bg-neutral-200" />}

        {/*
          The lifecycle verb, alone on its row, with what it costs beside it.
          Only one of the two is ever offered — the other is not a thing you can
          do to a rule in this state, and a disabled button offering it would be
          a control with no path to firing.
        */}
        <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
          <span className="text-xs text-danger-text">
            {isActive
              ? 'Stops adding members. Everyone it already added stays where they are.'
              : `Adds every matching user to ${targetPhrase(rule)}. Pausing it again removes nobody.`}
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
        <p className="mt-2 text-sm text-neutral-700">
          Pausing the rule afterwards does <span className="font-semibold">not</span> remove anyone
          it added — Okta&rsquo;s rule engine only ever adds members. Those people stay in the
          groups, no longer attributed to any rule.
        </p>
      </Modal>
    </>
  );
};

export default RuleLifecycleActions;
