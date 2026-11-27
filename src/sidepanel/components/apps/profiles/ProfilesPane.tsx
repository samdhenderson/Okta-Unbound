/**
 * @module sidepanel/components/apps/profiles/ProfilesPane
 * @description The app rung's Profiles pane: which people assigned this app
 * individually hold a profile a group could hold instead.
 *
 * Its states, from {@link module:sidepanel/components/apps/profiles/useAssignmentProfiles}:
 *
 * - **preparing** — the schema and mappings are being read: a skeleton.
 * - **offer** — the offer first, with its cost; *What gets compared* folded.
 * - **nothing comparable** — only when every attribute is personal to each user.
 * - **scanning** — the steps, the bar, the elapsed time; Cancel is the bar's.
 * - **stopped / failed** — the reason nothing is shown, and the offer again.
 *   A partial read never renders a count.
 * - **results** — {@link module:sidepanel/components/apps/profiles/ProfileResultsView}.
 */
import React from 'react';
import { EmptyState, Skeleton } from '../../shared';
import ComparedAttributes from './ComparedAttributes';
import type { ConvertTarget } from './CoveredSection';
import ProfileResultsView from './ProfileResultsView';
import ScanOffer from './ScanOffer';
import ScanProgress from './ScanProgress';
import type { FitGroup, ProfileResults } from './profilesModel';
import {
  SCAN_STOPPED_TEXT,
  everyAttributePersonal,
  exclusionText,
  prepareFailedText,
  scanFailedText,
} from './profilesText';
import type { ProfilesState } from './useAssignmentProfiles';

/** Props for {@link ProfilesPane}. */
export interface ProfilesPaneProps {
  /** The app's display label. */
  appLabel: string;
  /** Where the pane stands. */
  state: ProfilesState;
  /** The arranged result, once a scan completed. */
  results: ProfileResults | null;
  /** Whether an Okta tab is connected — nothing is offered without one. */
  connected: boolean;
  /** Names a group id from the snapshot. */
  resolveGroupName: (groupId: string) => string | undefined;
  /** Where Convert opens. */
  convert: ConvertTarget;
  onScan: () => void;
  onRescan: () => void;
  onRetryPrepare: () => void;
  /** Open the add confirm; omitted when no run may be offered. */
  onAdd?: (fit: FitGroup) => void;
  /** The rung is on screen — its clocks tick only then. */
  active?: boolean;
}

/**
 * The Profiles pane, in whichever state its reads are in.
 *
 * @param props - See {@link ProfilesPaneProps}.
 */
const ProfilesPane: React.FC<ProfilesPaneProps> = ({
  appLabel,
  state,
  results,
  connected,
  resolveGroupName,
  convert,
  onScan,
  onRescan,
  onRetryPrepare,
  onAdd,
  active = true,
}) => {
  const scan = connected ? onScan : undefined;
  switch (state.kind) {
    case 'idle':
      if (connected)
        return <Skeleton variant="row" count={2} label={`Reading ${appLabel}'s profile schema`} />;
      return (
        <EmptyState
          icon="link"
          title="No Okta tab is connected"
          description={`Open ${appLabel}'s org in a tab to read which attributes a group could hold.`}
        />
      );
    case 'preparing':
      return <Skeleton variant="row" count={2} label={`Reading ${appLabel}'s profile schema`} />;
    case 'prepare-failed':
    case 'prepare-stopped':
      return (
        <EmptyState
          icon="alert"
          title={state.kind === 'prepare-stopped' ? 'Reading stopped' : 'Nothing to compare yet'}
          description={
            state.kind === 'prepare-stopped'
              ? 'The profile mappings were not read to the end, so what to compare is not known.'
              : prepareFailedText(state.read)
          }
          actions={
            connected
              ? [{ label: 'Read again', onClick: onRetryPrepare, variant: 'secondary' }]
              : []
          }
        />
      );
    case 'nothing-comparable':
      return everyAttributePersonal(state.attributes) ? (
        <EmptyState
          icon="user"
          title="Nothing to scan"
          description={`Every attribute on ${appLabel} is personal to each user, so no group can hold it.`}
        />
      ) : (
        <div className="space-y-(--sp-rung)">
          <p className="text-sm text-neutral-700">
            No attribute on {appLabel} can be compared, so nothing is scanned.{' '}
            {state.attributes.excluded.length === 1 &&
              exclusionText(state.attributes.excluded[0].reason)}
          </p>
          <ComparedAttributes attributes={state.attributes} defaultOpen />
        </div>
      );
    case 'offer':
      return (
        <ScanOffer
          appLabel={appLabel}
          attributes={state.attributes}
          cost={state.cost}
          onScan={scan}
        />
      );
    case 'scanning':
      return <ScanProgress progress={state.progress} startedAt={state.startedAt} active={active} />;
    case 'stopped':
    case 'scan-failed':
      return (
        <ScanOffer
          appLabel={appLabel}
          attributes={state.attributes}
          cost={state.cost}
          onScan={scan}
          notice={state.kind === 'stopped' ? SCAN_STOPPED_TEXT : scanFailedText(state.step)}
        />
      );
    case 'results':
      // `results` is derived from this same state; it is never null here.
      if (!results) return null;
      return (
        <ProfileResultsView
          appLabel={appLabel}
          results={results}
          attributes={state.attributes}
          mappingSplit={state.analysis.mappingSplit}
          scannedAt={state.data.scannedAt}
          stale={state.stale}
          resolveGroupName={resolveGroupName}
          convert={convert}
          onRescan={connected ? onRescan : undefined}
          onAdd={connected ? onAdd : undefined}
          active={active}
        />
      );
  }
};

export default ProfilesPane;
