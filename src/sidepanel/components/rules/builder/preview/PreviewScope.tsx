/**
 * @module sidepanel/components/rules/builder/preview/PreviewScope
 * @description The group-scoped preview's own states, as pure renders: the
 * offer to preview within a group (picker, the picked group's size and holding
 * mode, and the walk's quote), the re-read an edit can need, and the note beside
 * a scoped outcome saying whose counts these are and why org-wide totals are
 * not stated.
 *
 * The picker is the rules surface's own `RuleTargetPicker`: the same live group
 * search, labelled for this use.
 */
import React from 'react';
import { AlertMessage, Button } from '../../../shared';
import RuleTargetPicker, { type GroupHit } from '../../RuleTargetPicker';
import type { CandidateWithheldReason } from '../../../../../shared/rules/builder/preview/candidateSearch';
import type { ScopeGroup } from '../../../../hooks/useGroupScopedPreview';
import type { VerbCost } from '../../../../selection/verbs/types';
import type { ScopeOffer } from './useBuilderPreview';
import type { ScopeCoverage } from './previewOutcome';
import { needsScopeText } from './previewCopy';
import {
  heldModeText,
  modeText,
  ORG_TOTALS_WITHHELD_TEXT,
  SCOPE_OFFER_TEXT,
  SCOPE_PICKER_LABEL,
  sizeFailedText,
  sizeText,
  sizingText,
  staleAttributesText,
  tooLargeText,
} from './scopeCopy';
import PreviewOffer from './PreviewOffer';

const NONE_TAKEN: ReadonlySet<string> = new Set();

/** The props every scope state shares. */
interface ScopeActions {
  /** Search the org's groups by name; absent omits the picker. */
  searchGroups?: (query: string) => Promise<GroupHit[]>;
  /** Pick the group to preview within. */
  onPick: (group: ScopeGroup) => void;
  /** Walk the picked group, or re-read the held one. */
  onWalk: () => void;
  /** Back to the picker. */
  onClear: () => void;
}

/** Props for {@link PreviewScopeOffer}. */
export interface PreviewScopeOfferProps extends ScopeActions {
  /** Why no user search bounds the condition. */
  reason: CandidateWithheldReason;
  /** Where the picker stands. */
  scope: ScopeOffer;
}

const ChangeGroup: React.FC<{ onClear: () => void }> = ({ onClear }) => (
  <Button size="sm" variant="ghost" onClick={onClear}>
    Change group
  </Button>
);

/**
 * The needs-scope state: why no search bounds the condition, and the group picker.
 *
 * @param props - See {@link PreviewScopeOfferProps}.
 */
export const PreviewScopeOffer: React.FC<PreviewScopeOfferProps> = ({
  reason,
  scope,
  searchGroups,
  onPick,
  onWalk,
  onClear,
}) => {
  const picker = searchGroups && (
    <RuleTargetPicker
      label={SCOPE_PICKER_LABEL}
      searchGroups={searchGroups}
      takenIds={NONE_TAKEN}
      // The sizing read replaces the name with Okta's own; the id stands in until then.
      onPick={(group) => onPick({ id: group.id, name: group.name ?? group.id })}
    />
  );
  return (
    <div className="space-y-2">
      <p className="text-sm text-neutral-700">
        {needsScopeText(reason)} {SCOPE_OFFER_TEXT}
      </p>
      {scope.phase === 'unpicked' && picker}
      {scope.phase === 'sizing' && (
        <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
          <p role="status" className="text-sm text-neutral-700">
            {sizingText(scope.group.name)}
          </p>
          <ChangeGroup onClear={onClear} />
        </div>
      )}
      {scope.phase === 'size-failed' && (
        <>
          <AlertMessage message={{ text: sizeFailedText(scope.group.name), type: 'warning' }} />
          {picker}
        </>
      )}
      {scope.phase === 'too-large' && (
        <>
          <p className="text-sm text-neutral-700">
            {tooLargeText(scope.group.name, scope.memberCount)}
          </p>
          {picker}
        </>
      )}
      {scope.phase === 'sized' && (
        <div className="space-y-2 rounded-md border border-neutral-200 px-(--sp-row-x) py-(--sp-row-y)">
          <p className="text-sm font-semibold text-neutral-900">
            {sizeText(scope.group.name, scope.memberCount)}
          </p>
          <p className="text-xs text-neutral-600">{modeText(scope.mode, scope.memberCount)}</p>
          <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
            <PreviewOffer
              label={`Preview within ${scope.group.name}`}
              quote={scope.quote}
              onClick={onWalk}
              primary
            />
            <ChangeGroup onClear={onClear} />
          </div>
        </div>
      )}
    </div>
  );
};

/** Props for {@link PreviewScopeStale}. */
export interface PreviewScopeStaleProps extends Pick<ScopeActions, 'onWalk' | 'onClear'> {
  /** The held group. */
  group: ScopeGroup;
  /** The attributes the condition reads that were not kept. */
  missing: readonly string[];
  /** What a re-read spends. */
  quote: VerbCost;
}

/**
 * The stale-attributes state: the edit reads attributes the held projection
 * dropped, so the held members cannot decide it, and a re-read is offered.
 *
 * @param props - See {@link PreviewScopeStaleProps}.
 */
export const PreviewScopeStale: React.FC<PreviewScopeStaleProps> = ({
  group,
  missing,
  quote,
  onWalk,
  onClear,
}) => (
  <div className="space-y-2">
    <p className="text-sm text-neutral-700">{staleAttributesText(group.name, missing)}</p>
    <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
      <PreviewOffer label={`Re-read ${group.name}`} quote={quote} onClick={onWalk} primary />
      <ChangeGroup onClear={onClear} />
    </div>
  </div>
);

/** Props for {@link PreviewScopeNote}. */
export interface PreviewScopeNoteProps extends Pick<ScopeActions, 'onWalk' | 'onClear'> {
  /** The scope the outcome counted. */
  scope: ScopeCoverage;
  /** What a re-read spends. */
  quote: VerbCost;
}

/**
 * Beside a scoped outcome: what is held, why org totals are absent, and the
 * scope's controls. A walk that stopped short offers a re-read.
 *
 * @param props - See {@link PreviewScopeNoteProps}.
 */
export const PreviewScopeNote: React.FC<PreviewScopeNoteProps> = ({
  scope,
  quote,
  onWalk,
  onClear,
}) => (
  <div className="space-y-2">
    <p className="text-xs text-neutral-600">
      {heldModeText(scope)} {ORG_TOTALS_WITHHELD_TEXT}
    </p>
    <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
      {scope.stop !== 'finished' ? (
        <PreviewOffer label={`Re-read ${scope.group.name}`} quote={quote} onClick={onWalk} />
      ) : (
        <span />
      )}
      <ChangeGroup onClear={onClear} />
    </div>
  </div>
);
