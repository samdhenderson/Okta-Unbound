/**
 * @module sidepanel/components/rules/RuleActionBar
 * @description The rule detail rung's verb strip, for a single rule.
 *
 * @remarks
 * - It follows `UserActionBar`'s reference shape: the entity plus one callback per verb in, the
 *   `ActionDescriptor[]` and the tier's contents out. `ActionBar` owns **More**.
 * - Activate and deactivate look reversible and are not: **deactivating a rule removes nobody**.
 *   Okta's rule engine only ever adds, so activation writes memberships deactivation will not take
 *   back, and deactivation strands memberships reactivation will not re-attribute. Both start
 *   behind **More**, with the consequence stated beside the control ({@link RuleLifecycleActions}).
 * - The row holds *Preview impact*, which writes nothing and is `primary`. A rule that targets no
 *   groups has no population to compute a change for, so the verb is omitted and the strip has no
 *   `primary`.
 * - *Check user* is read-only, so it sits in the row. It fetches a subject, which is two requests,
 *   so it is never `primary` and names its cost in its `title`. With no tab to read from it is
 *   omitted, never disabled.
 * - *Edit groups* and **Edit condition** are not strip verbs: each one's object is one section's
 *   data, so each sits in that section's `DetailSection.actions` slot (`RuleTargetsEditor`,
 *   `RuleConditionSection`). **Edit condition** reads **Draft condition** while a save cannot be
 *   offered and opens the builder rung, whose own strip saves.
 * - **Delete rule** is absent because `deleteGroupRule` is reachable only as the retire half of a
 *   merge. **View in Okta** stays a real `<a>` in the detail view's metadata row, because a
 *   descriptor carries no `href` and Okta has no per-rule route.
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
  /** Request deactivation. Opens `RuleImpactModal`, which is this verb's confirm. */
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
            label: 'Check user',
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
