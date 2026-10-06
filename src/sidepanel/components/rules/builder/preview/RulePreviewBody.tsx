/**
 * @module sidepanel/components/rules/builder/preview/RulePreviewBody
 * @description The body of the builder's "Who this catches" section, as a
 * pure render of {@link BuilderPreviewView}: every state the preview can be in,
 * then the one-hop impact and the pinned test user.
 *
 * The four states (`docs/ux-guidelines.md`): gated idle (`armed`, `needs-scope`
 * with its group picker, `stale-attributes` with its re-read — each with the
 * quote and the button that spends it), loading (`running` — progress, a row
 * skeleton, Cancel), error (`failed` — a danger alert with Retry), and loaded
 * (`done`; a group-scoped outcome says whose counts they are). `idle` and
 * `withheld` say why nothing is on offer.
 */
import React from 'react';
import { AlertMessage, Button, Eyebrow, Skeleton, type GroupNameResolver } from '../../../shared';
import type { GroupHit } from '../../RuleTargetPicker';
import { GROUP_SCOPE_QUOTE, type ScopeGroup } from '../../../../hooks/useGroupScopedPreview';
import type { BuilderPreviewView } from './useBuilderPreview';
import type { PreviewImpact as PreviewImpactModel } from './impactModel';
import type { PinnedUserView } from './usePinnedUserCheck';
import type { AppsReadView } from './usePreviewAppsRead';
import {
  FAILURE_TEXT,
  IDLE_TEXT,
  NOT_CONNECTED_TEXT,
  progressText,
  STALE_TEXT,
} from './previewCopy';
import { scopedTilesText } from './scopeCopy';
import PreviewOffer from './PreviewOffer';
import { PreviewScopeNote, PreviewScopeOffer, PreviewScopeStale } from './PreviewScope';
import PreviewStepDown from './PreviewStepDown';
import PreviewTiles from './PreviewTiles';
import PreviewChangedList from './PreviewChangedList';
import PreviewImpact from './PreviewImpact';
import PinnedUserCheck from './PinnedUserCheck';

/** Props for {@link RulePreviewBody}. */
export interface RulePreviewBodyProps {
  /** Where the preview stands. */
  view: BuilderPreviewView;
  /** The one-hop impact on the target groups. */
  impact: PreviewImpactModel;
  /** The user open in the Okta tab; `null` omits the block. */
  pinned: PinnedUserView;
  /** Run the armed preview, or retry a failed one. */
  onRun: () => void;
  /** Search the org's groups by name, for the scope picker; absent omits the picker. */
  searchGroups?: (query: string) => Promise<GroupHit[]>;
  /** Pick the group to preview within. */
  onPickScope: (group: ScopeGroup) => void;
  /** Walk the picked group, or re-read the held one. */
  onWalkScope: () => void;
  /** Back to the group picker. */
  onClearScope: () => void;
  /** Stop whatever is running. */
  onCancel: () => void;
  /** Load the pinned user. */
  onCheckPinned: () => void;
  /** Names group ids throughout. */
  resolveGroupName?: GroupNameResolver;
  /** The impact block's full app list: its offer, progress or completion. */
  appsRead?: AppsReadView;
  /** Read every assigned app. */
  onReadApps?: () => void;
}

/** The state-dependent half: offers, progress, failure, or the outcome. */
const PreviewState: React.FC<
  Omit<RulePreviewBodyProps, 'impact' | 'pinned' | 'onCheckPinned' | 'appsRead' | 'onReadApps'>
> = ({
  view,
  onRun,
  searchGroups,
  onPickScope,
  onWalkScope,
  onClearScope,
  onCancel,
  resolveGroupName,
}) => {
  const scopeActions = {
    onPick: onPickScope,
    onWalk: onWalkScope,
    onClear: onClearScope,
  };
  switch (view.kind) {
    case 'idle':
      return <p className="text-sm italic text-neutral-600">{IDLE_TEXT}</p>;
    case 'withheld':
      return <p className="text-sm italic text-neutral-600">{NOT_CONNECTED_TEXT}</p>;
    case 'armed':
      return <PreviewOffer label="Preview" quote={view.quote} onClick={onRun} primary />;
    case 'needs-scope':
      return (
        <PreviewScopeOffer
          reason={view.reason}
          scope={view.scope}
          searchGroups={searchGroups}
          {...scopeActions}
        />
      );
    case 'stale-attributes':
      return (
        <PreviewScopeStale
          group={view.group}
          missing={view.missing}
          quote={view.quote}
          onWalk={onWalkScope}
          onClear={onClearScope}
        />
      );
    case 'running':
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
            <p role="status" className="text-sm text-neutral-700">
              {progressText(view.progress)}
            </p>
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          </div>
          <Skeleton variant="row" count={3} label="Reading users for the preview" />
        </div>
      );
    case 'failed':
      return (
        <AlertMessage
          message={{ text: FAILURE_TEXT[view.reason], type: 'danger' }}
          action={{
            label: 'Retry',
            onClick: view.reason === 'scope-failed' ? onWalkScope : onRun,
          }}
        />
      );
    case 'done': {
      const { outcome } = view;
      const { scope } = outcome.coverage;
      return (
        <div className="space-y-(--sp-card)" aria-busy={view.stale || undefined}>
          {view.stale && (
            <p role="status" className="text-xs text-neutral-600">
              {STALE_TEXT}
            </p>
          )}
          {scope?.stop === 'failed' && (
            <AlertMessage
              message={{ text: FAILURE_TEXT['scope-failed'], type: 'danger' }}
              action={{ label: 'Retry', onClick: onWalkScope }}
            />
          )}
          <PreviewStepDown outcome={outcome} />
          {scope && outcome.targets.length > 0 && (
            <p className="text-xs text-neutral-600">{scopedTilesText(scope.group.name)}</p>
          )}
          <PreviewTiles targets={outcome.targets} resolveGroupName={resolveGroupName} />
          <PreviewChangedList
            changed={outcome.changed}
            sampleUsers={outcome.sampleUsers}
            expression={view.expression}
            resolveGroupName={resolveGroupName}
          />
          {scope && (
            <PreviewScopeNote
              scope={scope}
              quote={view.scopeQuote ?? GROUP_SCOPE_QUOTE}
              onWalk={onWalkScope}
              onClear={onClearScope}
            />
          )}
          {scope && view.previewQuote && (
            <PreviewOffer label="Preview by search" quote={view.previewQuote} onClick={onRun} />
          )}
        </div>
      );
    }
  }
};

/**
 * The preview section's body.
 *
 * @param props - See {@link RulePreviewBodyProps}.
 */
const RulePreviewBody: React.FC<RulePreviewBodyProps> = ({
  impact,
  pinned,
  onCheckPinned,
  appsRead,
  onReadApps,
  ...state
}) => (
  <div className="space-y-(--sp-card)">
    <PreviewState {...state} />
    {impact.groups.length > 0 && (
      <div className="space-y-1">
        <Eyebrow as="h3">What rides on the target groups</Eyebrow>
        <PreviewImpact
          impact={impact}
          resolveGroupName={state.resolveGroupName}
          appsRead={appsRead}
          onReadApps={onReadApps}
        />
      </div>
    )}
    {pinned && (
      <div className="space-y-1">
        <Eyebrow as="h3">The user open in Okta</Eyebrow>
        <PinnedUserCheck
          view={pinned}
          onCheck={onCheckPinned}
          resolveGroupName={state.resolveGroupName}
        />
      </div>
    )}
  </div>
);

export default RulePreviewBody;
