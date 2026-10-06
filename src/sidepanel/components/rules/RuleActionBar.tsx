/**
 * @module sidepanel/components/rules/RuleActionBar
 * @description The rule detail rung's verb strip, for a single rule.
 *
 * Follows `UserActionBar`'s reference shape exactly: the entity plus one
 * callback per verb in, the `ActionDescriptor[]` and the tier's contents out,
 * and no disclosure button of its own — `ActionBar` owns **More**.
 *
 * A rule's activate/deactivate pair looks reversible and is not: **deactivating
 * a rule removes nobody** (D-052). Okta's rule engine only ever adds, so
 * activation writes memberships deactivation will not take back, and
 * deactivation strands memberships reactivation will not re-attribute. Both
 * start behind **More**, with the consequence stated beside the control
 * ({@link RuleLifecycleActions}).
 *
 * *Edit groups* is not here. Its object is one section's data — the rule's
 * target groups — so it sits in that section's `DetailSection.actions` slot
 * (`RuleTargetsEditor`), not on the page's strip. The old *Add target group*
 * tier verb is gone with the replacement-rule flow it fronted: Okta now edits a
 * rule's targets in place.
 *
 * That leaves the row *Preview impact*, which writes nothing and holds
 * `primary`. A rule that targets no groups has no population to compute a change
 * for, so the verb is omitted and the strip has no `primary` at all.
 *
 * *Evaluate user* sits beside it: read-only, so it belongs in the row, but it
 * fetches a subject — two requests — so it is never `primary` and names its
 * cost in its `title`. Offered only with a tab to read from; with none it is
 * omitted, never disabled (ADR-0010).
 *
 * Three verbs are deliberately absent. **Delete rule** has no standalone hook —
 * `deleteGroupRule` is reachable only as the retire half of a merge. **Edit
 * condition** (**Draft condition** while a save cannot be offered) is not a strip
 * verb for the same reason *Edit groups* is not: its object is one section's data,
 * so it sits in the *When* card's `DetailSection.actions` slot
 * (`RuleConditionSection`) and opens the builder rung, whose own strip saves. **View
 * in Okta** stays a real `<a>` in the detail view's metadata row, because a
 * descriptor carries no `href` and Okta has no per-rule route.
 */
import React from 'react';
import { ActionBar, type ActionDescriptor } from '../shared';
import RuleLifecycleActions from './RuleLifecycleActions';
import type { FormattedRule } from '../../../shared/types';

/** Props for {@link RuleActionBar}. */
export interface RuleActionBarProps {
  /** The rule being browsed. */
  rule: FormattedRule;
  /**
   * Open the read-only impact preview. Omitted when the rule targets no groups:
   * there is no population to compute a change for, so the verb has no object.
   */
  onPreviewImpact?: () => void;
  /**
   * Open the user picker for a qualification check. Omitted when no Okta tab
   * can serve the two requests a subject costs.
   */
  onCheckUser?: () => void;
  /** Whether the disclosure tier is open. Owned by the tab, so it collapses on a rung change. */
  tierOpen: boolean;
  onTierOpenChange: (open: boolean) => void;
  /** True while a confirmed lifecycle write is in flight. */
  isLifecycleLoading?: boolean;
  /** Whether the activation confirm is armed. */
  isConfirmingActivate: boolean;
  onRequestActivate: () => void;
  onCancelActivate: () => void;
  onConfirmActivate: () => void;
  /** Request deactivation — opens `RuleImpactModal`, which is this verb's confirm. */
  onRequestDeactivate: () => void;
  /** Defaults to `true`; pass `false` in a story, where there is nothing to scroll. */
  sticky?: boolean;
}

/**
 * The rule detail rung's action strip.
 *
 * @example
 * ```tsx
 * <RuleActionBar
 *   rule={rule}
 *   onPreviewImpact={() => impact.open(toImpactInput(rule), 'preview')}
 *   tierOpen={tierOpen}
 *   onTierOpenChange={setTierOpen}
 *   {...lifecycleHandlers}
 * />
 * ```
 */
const RuleActionBar: React.FC<RuleActionBarProps> = ({
  rule,
  onPreviewImpact,
  onCheckUser,
  tierOpen,
  onTierOpenChange,
  isLifecycleLoading,
  isConfirmingActivate,
  onRequestActivate,
  onCancelActivate,
  onConfirmActivate,
  onRequestDeactivate,
  sticky = true,
}) => {
  const actions: ActionDescriptor[] = [
    ...(onPreviewImpact
      ? [
          {
            id: 'preview-impact',
            label: 'Preview impact',
            icon: 'users',
            variant: 'primary',
            onClick: onPreviewImpact,
            title: 'Work out who would stop being attributed to this rule. Writes nothing.',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(onCheckUser
      ? [
          {
            id: 'check-user',
            label: 'Evaluate user',
            icon: 'user',
            priority: 'flex',
            onClick: onCheckUser,
            title:
              'Pick a user and see whether this rule qualifies them. Reads the user and their groups — two requests, writes nothing.',
          } satisfies ActionDescriptor,
        ]
      : []),
  ];

  return (
    <ActionBar
      ariaLabel={`Actions for ${rule.name}`}
      sticky={sticky}
      actions={actions}
      tierOpen={tierOpen}
      onTierOpenChange={onTierOpenChange}
      testId="rule-action-bar"
      expansion={
        /* Mounted whether or not it is open; `ActionBar` holds it out of the tab order
           and the accessible tree with `inert` while closed. */
        <RuleLifecycleActions
          rule={rule}
          isLifecycleLoading={isLifecycleLoading}
          isConfirmingActivate={isConfirmingActivate}
          onRequestActivate={onRequestActivate}
          onCancelActivate={onCancelActivate}
          onConfirmActivate={onConfirmActivate}
          onRequestDeactivate={onRequestDeactivate}
        />
      }
    />
  );
};

export default RuleActionBar;
