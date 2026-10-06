/**
 * @module sidepanel/components/rules/builder/preview/PinnedUserCheck
 * @description The user open in the Okta tab, checked against the draft
 * condition: offered with its cost, loaded on a press, then a mark (matches,
 * does not match, excluded, not determined) that follows every edit, over the
 * clause ledger that explains it.
 *
 * Rendered only while a user is open in the Okta tab — with none there is
 * nothing to check, and the block is omitted rather than shown disabled.
 */
import React from 'react';
import {
  Badge,
  Button,
  ClauseLedger,
  LoadingSpinner,
  type BadgeVariant,
  type GroupNameResolver,
} from '../../../shared';
import { costSentence } from '../../../../selection/verbs/costSentence';
import { unevaluableReasonText } from '../../../../../shared/rules/unevaluableReasonText';
import type { RuleUserVerdict } from '../../../../../shared/membership/qualificationTypes';
import { exclusionSentence } from '../../../qualification/qualificationText';
import type { PinnedUserView } from './usePinnedUserCheck';
import {
  PINNED_FAILURE_TEXT,
  PINNED_VERDICT,
  pinnedLoadingText,
  pinnedPrompt,
  pinnedStatusNote,
} from './previewCopy';

/** Props for {@link PinnedUserCheck}. */
export interface PinnedUserCheckProps {
  /** The pinned user's state; never `null` here — the caller omits the block. */
  view: NonNullable<PinnedUserView>;
  /** Load the pinned user. */
  onCheck: () => void;
  /** Names group ids in the ledger. */
  resolveGroupName?: GroupNameResolver;
}

/** The verdict's key: exclusion first, then the condition's own outcome. */
type VerdictKey = keyof typeof PINNED_VERDICT;

const VERDICT_VARIANT: Record<VerdictKey, BadgeVariant> = {
  match: 'success',
  'no-match': 'danger',
  excluded: 'danger',
  unevaluable: 'neutral',
};

/** Which mark a verdict earns. Read from the typed verdict, never from copy. */
function verdictKey(verdict: RuleUserVerdict): VerdictKey {
  return verdict.exclusion !== 'none' ? 'excluded' : verdict.condition.outcome;
}

/**
 * The pinned test user block.
 *
 * @param props - See {@link PinnedUserCheckProps}.
 */
const PinnedUserCheck: React.FC<PinnedUserCheckProps> = ({ view, onCheck, resolveGroupName }) => {
  if (view.kind === 'offer' || view.kind === 'failed') {
    return (
      <div className="space-y-1">
        <p className="text-sm text-neutral-700">{pinnedPrompt(view.name)}</p>
        {view.kind === 'failed' && (
          <p role="alert" className="text-xs text-danger-text">
            {PINNED_FAILURE_TEXT[view.reason]}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-(--sp-field)">
          <Button size="sm" onClick={onCheck}>
            {view.kind === 'failed' ? 'Try again' : 'Check this user'}
          </Button>
          {view.kind === 'offer' && (
            <span className="text-xs text-neutral-600">{costSentence(view.quote)}</span>
          )}
        </div>
      </div>
    );
  }
  if (view.kind === 'loading') {
    return (
      <div role="status" className="flex items-center gap-(--sp-inline) text-sm text-neutral-700">
        <LoadingSpinner size="sm" />
        {pinnedLoadingText(view.name)}
      </div>
    );
  }

  const { verdict, user, groupContext, name } = view;
  const key = verdictKey(verdict);
  const mark = PINNED_VERDICT[key];
  const condition = verdict.condition;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-(--sp-inline)">
        <span className="text-sm font-semibold text-neutral-900">{name}</span>
        <Badge variant={VERDICT_VARIANT[key]}>{mark.label}</Badge>
      </div>
      <p className="text-sm text-neutral-700">
        {mark.sentence}
        {key === 'unevaluable' &&
          condition.outcome === 'unevaluable' &&
          ` ${unevaluableReasonText(condition.reasonCode)}`}
      </p>
      {verdict.exclusion !== 'none' && (
        <p className="text-xs text-neutral-600">{exclusionSentence(verdict.exclusion)}</p>
      )}
      {key === 'match' && view.statusScope !== 'in' && (
        <p className="text-xs text-neutral-600">
          {pinnedStatusNote(user.status, view.statusScope)}
        </p>
      )}
      <ClauseLedger
        expression={verdict.expression}
        user={user}
        groupContext={groupContext}
        resolveGroupName={resolveGroupName}
      />
    </div>
  );
};

export default PinnedUserCheck;
