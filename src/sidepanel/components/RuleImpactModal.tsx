/**
 * @module sidepanel/components/RuleImpactModal
 * @description Read-only "what does this rule hold up?" preview for a group rule.
 *
 * Shows a rule's target groups with live member counts and, crucially, how many
 * members are held by this rule **alone** — nobody else's rule explains their
 * membership. Doubles as the confirmation gate for a deactivation: in
 * `deactivate` mode its footer commits the change. Computation is read-only —
 * see `shared/membership/ruleImpact`.
 *
 * **Deactivating a rule removes nobody** (D-052): Okta keeps every existing
 * membership and merely stops applying the rule to new users, so the deactivate
 * headline is that these members stay put and become *unattributed*. Removal exists
 * only on delete, which this panel does not offer.
 *
 * **What the population is, stated exactly.** The analysis reads every rule's
 * target groups and exclusions, so what it can assert is that *no other active
 * rule assigns these members to these groups*. It says that, rather than the
 * looser "appear to be held by this rule alone"; and the footnote names the one
 * thing Okta's listing does not report — whether a member was also added by hand.
 *
 * **A failed analysis blocks the deactivation.** The analysis exists to gate the
 * write, so while it has failed the Deactivate control is absent — not disabled,
 * because no handler can honestly run — and **Retry analysis** asks again.
 */
import React, { useId, useState } from 'react';
import Modal from './shared/Modal';
import Button from './shared/Button';
import IconButton from './shared/IconButton';
import LoadingSpinner from './shared/LoadingSpinner';
import StatCard from './shared/StatCard';
import Icon from './shared/Icon';
import AlertMessage from './shared/AlertMessage';
import Eyebrow from './shared/Eyebrow';
import type { RuleImpactSummary, TargetGroupImpact } from '../../shared/membership/ruleImpact';
import type { RuleImpactMode, RuleImpactStatus, RuleImpactProgress } from '../hooks/useRuleImpact';
import { userDisplayName } from '../../shared/utils/userDisplay';
import { pluralNoun } from '../../shared/utils/plural';
import type { ReadFailure } from '../../shared/readFailure';
import { readFailureText } from './shared/readFailureText';

/** How many solely-held members to list per group before collapsing to a count. */
const MAX_LISTED = 50;

interface RuleImpactModalProps {
  /** Whether the modal is shown. */
  isOpen: boolean;
  /** The rule name being analyzed (for the header/copy). */
  ruleName: string;
  /** Preview vs deactivation-confirmation intent. */
  mode: RuleImpactMode;
  /** Async status of the capture. */
  status: RuleImpactStatus;
  /** The captured summary once available. */
  summary: RuleImpactSummary | null;
  /** Why the analysis failed, when `status === 'error'`: a code, never Okta's text. */
  failure: ReadFailure | null;
  /** Load progress while capturing. */
  progress: RuleImpactProgress | null;
  /** Close/cancel the modal. */
  onClose: () => void;
  /** Commit the deactivation (only used in `deactivate` mode). */
  onConfirmDeactivate?: () => void;
  /** Run the analysis again after it failed. Without it, no retry is offered. */
  onRetry?: () => void;
  /** Jump to a target group in the Groups tab. */
  onNavigateToGroup?: (groupId: string) => void;
}

/** One target-group row with an expandable list of members held by this rule alone. */
const TargetGroupRow: React.FC<{
  group: TargetGroupImpact;
  onNavigateToGroup?: (groupId: string) => void;
}> = ({ group, onNavigateToGroup }) => {
  const [expanded, setExpanded] = useState(false);
  const disclosureId = useId();
  const hasSoleHolds = group.heldSolelyCount > 0;
  const listed = group.heldSolelyByRule.slice(0, MAX_LISTED);
  const overflow = group.heldSolelyCount - listed.length;
  const sharePct =
    group.memberCount > 0 ? Math.round((group.heldSolelyCount / group.memberCount) * 100) : 0;

  const memberLine = (
    <>
      <p className="text-sm font-medium text-neutral-900 truncate">{group.groupName}</p>
      <p className="text-xs text-neutral-500">
        {group.memberCount.toLocaleString()} {pluralNoun(group.memberCount, 'member')}
      </p>
    </>
  );

  return (
    <div
      className={`rounded-md border bg-white overflow-hidden ${
        hasSoleHolds ? 'border-warning-light' : 'border-neutral-200'
      }`}
    >
      <div className="flex items-center justify-between gap-3 px-(--sp-row-x) py-(--sp-row-y)">
        {/* Group name — deep-links to the Groups tab when navigation is wired.
            §3 exception — raw <button>: this is a name-plus-icon link, not a text
            CTA, so `Button`'s centred layout doesn't fit. */}
        {onNavigateToGroup ? (
          <button
            type="button"
            onClick={() => onNavigateToGroup(group.groupId)}
            title="View this group in the Groups tab"
            className="press press-subtle min-w-0 text-left hover:opacity-80"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <p className="text-sm font-medium text-neutral-900 truncate">{group.groupName}</p>
              <Icon type="chevron-right" size="xs" className="text-neutral-400 shrink-0" />
            </span>
            <p className="text-xs text-neutral-500">
              {group.memberCount.toLocaleString()} {pluralNoun(group.memberCount, 'member')}
            </p>
          </button>
        ) : (
          <div className="min-w-0">{memberLine}</div>
        )}

        <div className="flex items-center gap-(--sp-inline) shrink-0">
          {hasSoleHolds ? (
            <span className="px-2 py-0.5 rounded-md bg-warning-light text-warning-text text-xs font-bold border border-warning-light">
              {group.heldSolelyCount.toLocaleString()} held by this rule alone
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-md bg-success-light text-success-text text-xs font-medium border border-success-light">
              No change
            </span>
          )}
          {hasSoleHolds && (
            <IconButton
              label={`${expanded ? 'Hide' : 'Show'} members held by this rule alone in ${group.groupName}`}
              variant="ghost"
              size="sm"
              expanded={expanded}
              controls={disclosureId}
              onClick={() => setExpanded((v) => !v)}
            >
              <Icon
                type="chevron-right"
                size="sm"
                className={`transition-transform duration-(--dur-instant) ${expanded ? 'rotate-90' : ''}`}
              />
            </IconButton>
          )}
        </div>
      </div>

      {/* Share bar: at-a-glance proportion of the roster this rule alone accounts for. */}
      {hasSoleHolds && (
        <div className="h-1 bg-neutral-100" title={`${sharePct}% of members`}>
          <div className="h-full bg-warning" style={{ width: `${sharePct}%` }} />
        </div>
      )}

      {hasSoleHolds && expanded && (
        <ul
          id={disclosureId}
          className="border-t border-neutral-100 divide-y divide-neutral-100 max-h-56 overflow-y-auto scrollable-list"
        >
          {listed.map((user) => (
            <li
              key={user.id}
              className="px-(--sp-row-x) py-(--sp-row-y) flex items-center justify-between gap-3"
            >
              <span className="text-sm text-neutral-800 truncate">{userDisplayName(user)}</span>
              <span className="text-xs text-neutral-400 font-mono truncate">
                {user.profile.email || user.profile.login}
              </span>
            </li>
          ))}
          {overflow > 0 && (
            <li className="px-(--sp-row-x) py-(--sp-row-y) text-xs text-neutral-500">
              and {overflow.toLocaleString()} more…
            </li>
          )}
        </ul>
      )}
    </div>
  );
};

/**
 * Renders the rule-impact preview / deactivation-confirmation modal: the count of
 * members held by this rule alone plus a per-target-group breakdown. The lead
 * paragraph names the consequence of the verb in play.
 */
const RuleImpactModal: React.FC<RuleImpactModalProps> = ({
  isOpen,
  ruleName,
  mode,
  status,
  summary,
  failure,
  progress,
  onClose,
  onConfirmDeactivate,
  onRetry,
  onNavigateToGroup,
}) => {
  const isDeactivate = mode === 'deactivate';
  const totalHeldSolely = summary?.totalHeldSolely ?? 0;

  const footer = (
    <>
      <Button variant="secondary" onClick={onClose}>
        {isDeactivate ? 'Cancel' : 'Close'}
      </Button>
      {status === 'error' && onRetry && (
        <Button variant="primary" icon="refresh" onClick={onRetry}>
          Retry analysis
        </Button>
      )}
      {/* Withheld, not disabled, while the analysis has failed: the write it
          gates cannot honestly be offered without it. */}
      {isDeactivate && status !== 'error' && (
        <Button
          variant="danger"
          onClick={onConfirmDeactivate}
          disabled={status === 'loading'}
          title={status === 'loading' ? 'Wait for the impact analysis to finish' : undefined}
        >
          Deactivate rule
        </Button>
      )}
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isDeactivate ? 'Deactivate rule?' : 'Rule impact preview'}
      size="lg"
      footer={footer}
    >
      <div className="space-y-(--sp-card)">
        <p className="text-sm text-neutral-600">
          {isDeactivate ? 'Deactivating ' : 'Previewing '}
          <span className="font-semibold text-neutral-900">{ruleName}</span>
          {isDeactivate
            ? ' stops it placing new members. Nobody is removed from a group — Okta keeps existing memberships. No other active rule assigns the members below to these groups, so they would stay put with no rule left to explain their membership. Reactivating the rule restores it.'
            : ' — no other active rule assigns the members below to these groups. Deactivating it removes nobody; they stay in the group, no longer explained by any rule. Only deleting the rule can remove them, and that choice is irreversible.'}
        </p>

        {status === 'loading' && (
          <div className="py-6">
            <LoadingSpinner
              size="xl"
              centered
              message={progress ? progress.message : 'Analyzing rule impact…'}
            />
            {progress && progress.total > 0 && (
              <p className="mt-2 text-center text-xs text-neutral-500">
                Group {progress.current} of {progress.total}
              </p>
            )}
          </div>
        )}

        {status === 'error' && (
          <div className="space-y-(--sp-inline)">
            <AlertMessage
              message={{
                text: 'The impact analysis failed.',
                ...(failure ? { detail: readFailureText(failure) } : {}),
                type: 'danger',
              }}
            />
            <p className="text-sm text-neutral-700">
              {isDeactivate
                ? 'The impact analysis failed, so deactivation is withheld until it completes and you can see who this rule alone holds.'
                : 'Retry analysis reads the rule, its target groups and every other rule again.'}
            </p>
          </div>
        )}

        {status === 'done' && summary && (
          <>
            <div className="grid grid-cols-2 gap-(--sp-rung)">
              <StatCard
                title="Held by this rule alone"
                value={totalHeldSolely}
                color={totalHeldSolely > 0 ? 'warning' : 'success'}
                icon={totalHeldSolely > 0 ? 'alert' : 'check'}
                subtitle={`across ${summary.targetGroups.length} ${pluralNoun(summary.targetGroups.length, 'target group')}`}
              />
              <StatCard
                title="Current members"
                value={summary.distinctMemberCount}
                color="neutral"
                icon="users"
                subtitle="distinct, across targets"
              />
            </div>

            {/* `totalHeldSolely === 0` reads the same whether this rule was checked
                against a real inventory of other rules or there was none to check it
                against — say which one this is (D-047). */}
            {totalHeldSolely === 0 &&
              (summary.emptyRuleInventory ? (
                <p className="text-sm text-neutral-500">
                  This org has no other group rules, so there was nothing to check this rule
                  against.
                </p>
              ) : (
                <p className="text-sm text-neutral-500">
                  Checked against every other group rule in the org — none collide with this one.
                </p>
              ))}

            {/* Per-group breakdown */}
            {summary.targetGroups.length > 0 ? (
              <div className="space-y-(--sp-rung)">
                <Eyebrow>Target groups</Eyebrow>
                {summary.targetGroups.map((group) => (
                  <TargetGroupRow
                    key={group.groupId}
                    group={group}
                    onNavigateToGroup={onNavigateToGroup}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-neutral-500">This rule has no target groups.</p>
            )}

            <p className="text-xs text-neutral-400">
              Read from every rule’s target groups and exclusions — the attribution used across the
              app. Okta does not report whether a listed member was also added by hand.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
};

export default RuleImpactModal;
