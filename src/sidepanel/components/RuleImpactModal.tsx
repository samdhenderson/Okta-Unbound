/**
 * @module sidepanel/components/RuleImpactModal
 * @description Read-only "what does this rule hold up?" preview for a group rule, and the
 * confirm for deactivating it.
 *
 * @remarks
 * - The headline is how many members no other active rule assigns to these target groups
 *   (`shared/membership/ruleImpact`). The attribution cannot see manual additions, so one caveat
 *   says so.
 * - Deactivate copy states only what Okta documents: the rule stops assigning users, and only an
 *   inactive rule can be edited. Okta does not document what deactivating does to existing
 *   members, so the modal says exactly that and nothing more about it (`docs/claims.md`).
 * - A failed analysis withholds Deactivate (absent, not disabled) and offers **Retry analysis**.
 */
import React, { useId, useState } from 'react';
import {
  AlertMessage,
  Badge,
  Button,
  Eyebrow,
  IconButton,
  LoadingSpinner,
  Modal,
  TextLink,
} from './shared';
import Icon from './shared/Icon';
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

  // Long names wrap to two lines rather than truncating to an unreadable stub.
  const name = (
    <span
      className="line-clamp-2 break-words text-sm font-medium text-neutral-900"
      title={group.groupName}
    >
      {group.groupName}
    </span>
  );

  return (
    <div
      className={`rounded-md border bg-white overflow-hidden ${
        hasSoleHolds ? 'border-warning-light' : 'border-neutral-200'
      }`}
    >
      <div className="flex items-center justify-between gap-3 px-(--sp-row-x) py-(--sp-row-y)">
        <div className="min-w-0">
          {onNavigateToGroup ? (
            <TextLink
              tone="neutral"
              onClick={() => onNavigateToGroup(group.groupId)}
              title="View this group in the Groups tab"
              className="max-w-full gap-1.5"
            >
              {name}
              <Icon type="chevron-right" size="xs" className="text-neutral-400 shrink-0" />
            </TextLink>
          ) : (
            name
          )}
          <p className="text-xs text-neutral-500">
            {group.memberCount.toLocaleString()} {pluralNoun(group.memberCount, 'member')}
          </p>
        </div>

        <div className="flex items-center gap-(--sp-inline) shrink-0">
          <Badge variant={hasSoleHolds ? 'warning' : 'neutral'}>
            {group.heldSolelyCount.toLocaleString()} only via this rule
          </Badge>
          {hasSoleHolds && (
            <IconButton
              label={`${expanded ? 'Hide' : 'Show'} members held only by this rule in ${group.groupName}`}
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

      {/* Share bar: the part of the roster no other rule assigns. */}
      {hasSoleHolds && (
        <div className="h-1 bg-neutral-100 relative" title={`${sharePct}% of members`}>
          <div className="h-full bg-warning" style={{ width: `${sharePct}%` }} />
          <span className="sr-only">{sharePct}% of members held only by this rule</span>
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
              <span className="min-w-0 text-sm text-neutral-800 break-words">
                {userDisplayName(user)}
              </span>
              <span className="min-w-0 text-xs text-neutral-600 font-mono break-all text-right">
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
 * The finished analysis's headline: the count no other rule assigns, or one line
 * saying why there is none. The two zero lines are different facts.
 */
const ImpactHeadline: React.FC<{ summary: RuleImpactSummary }> = ({ summary }) => {
  const held = summary.totalHeldSolely;
  const groups = summary.targetGroups.length;
  const members = summary.distinctMemberCount;

  if (held === 0) {
    return (
      <p className="text-sm text-neutral-700">
        {summary.emptyRuleInventory
          ? 'No other group rules to compare against.'
          : 'No members held only by this rule.'}
      </p>
    );
  }

  return (
    <div className="space-y-1">
      <p className="flex flex-wrap items-baseline gap-x-(--sp-inline)">
        <span className="text-3xl font-bold tracking-tight tabular-nums text-warning-text">
          {held.toLocaleString()}
        </span>
        <span className="text-sm font-medium text-neutral-900">held only by this rule</span>
      </p>
      <p className="text-xs text-neutral-500">
        of {members.toLocaleString()} {pluralNoun(members, 'member')} across {groups}{' '}
        {pluralNoun(groups, 'target group')}. Okta doesn’t report which were also added by hand.
      </p>
    </div>
  );
};

/** The rule-impact preview, or in `deactivate` mode the deactivation confirm. */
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
        {/* Only Okta's documented facts: nothing about existing members. */}
        <p className="text-sm text-neutral-600 break-words">
          {isDeactivate && 'Deactivating '}
          <span className="font-semibold text-neutral-900">{ruleName}</span>
          {isDeactivate && ' stops it assigning users. Only inactive rules can be edited.'}
        </p>
        {isDeactivate && (
          <p className="text-sm text-neutral-600">
            Okta doesn’t document what deactivating does to existing members.
          </p>
        )}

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
          <AlertMessage
            message={{
              text: isDeactivate
                ? 'The impact analysis failed. Deactivation waits for it.'
                : 'The impact analysis failed.',
              ...(failure ? { detail: readFailureText(failure) } : {}),
              type: 'danger',
            }}
          />
        )}

        {status === 'done' && summary && (
          <>
            {summary.targetGroups.length > 0 && <ImpactHeadline summary={summary} />}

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
          </>
        )}
      </div>
    </Modal>
  );
};

export default RuleImpactModal;
