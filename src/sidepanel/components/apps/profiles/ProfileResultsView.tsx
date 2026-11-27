/**
 * @module sidepanel/components/apps/profiles/ProfileResultsView
 * @description A completed scan: when it ran with *Rescan*, one sentence of
 * where the individually assigned people stand, then the two sections an admin
 * can act on — *Already covered by a group* and *One group away* — and the
 * collapsed rest, *Can't move as-is*.
 *
 * When no one may be matched to a group (the resolution model disagreed with
 * Okta, or no group-assigned user could check it), the reason is said and only
 * the configurations — read, not modelled — are listed. A section with nobody
 * in it is not drawn; the opening sentence already counts every outcome.
 */
import React, { useEffect, useState } from 'react';
import { AlertMessage, DetailSection, TextLink } from '../../shared';
import { pluralize } from '@/shared/utils/plural';
import CantMoveSection from './CantMoveSection';
import ClusterList from './ClusterList';
import ComparedAttributes from './ComparedAttributes';
import CoveredSection, { type ConvertTarget } from './CoveredSection';
import FitGroupsSection from './FitGroupsSection';
import type { MappingSplit } from './assignmentProfiles';
import type { FitGroup, ProfileResults } from './profilesModel';
import { attributeTitle as titleOf, scannedAgo, withheldText } from './profilesText';
import type { ComparableAttributeSet } from '@/shared/appProfiles/appUserSchema';

/** How often *Scanned N min ago* re-reads the time. */
const AGO_TICK = 30_000;

/** Props for {@link ProfileResultsView}. */
export interface ProfileResultsViewProps {
  /** The app's display label. */
  appLabel: string;
  /** The arranged result. */
  results: ProfileResults;
  /** The attributes the scan compared. */
  attributes: ComparableAttributeSet;
  /** Per mapped attribute, how the direct users' values stand against it. */
  mappingSplit: readonly MappingSplit[];
  /** Epoch millis the scan finished. */
  scannedAt: number;
  /** A write landed since this scan; verbs are withheld until a rescan. */
  stale: boolean;
  /** Names a group id from the snapshot. */
  resolveGroupName: (groupId: string) => string | undefined;
  /** Where Convert opens. */
  convert: ConvertTarget;
  /** Scan again; omitted when no Okta tab is connected. */
  onRescan?: () => void;
  /** Open the add confirm; omitted when no run may be offered. */
  onAdd?: (fit: FitGroup) => void;
  /** The rung is on screen; the *Scanned N min ago* clock ticks only then. */
  active?: boolean;
}

/** The opening sentence: every outcome, counted. */
function standingText(results: Extract<ProfileResults, { kind: 'asserted' }>): string {
  const notCompared = results.withheld.reduce((sum, bucket) => sum + bucket.users.length, 0);
  const parts = [
    `${results.coveredCount.toLocaleString()} already covered by a group`,
    `${results.fitCount.toLocaleString()} one group away`,
    `${(results.nearCount + results.noFitCount).toLocaleString()} can't move as-is`,
  ];
  if (notCompared > 0) parts.push(`${notCompared.toLocaleString()} not compared`);
  return `${pluralize(results.directCount, 'user')} ${results.directCount === 1 ? 'is' : 'are'} assigned individually: ${parts.join(', ')}.`;
}

/**
 * A completed scan's result.
 *
 * @param props - See {@link ProfileResultsViewProps}.
 */
const ProfileResultsView: React.FC<ProfileResultsViewProps> = ({
  appLabel,
  results,
  attributes,
  mappingSplit,
  scannedAt,
  stale,
  resolveGroupName,
  convert,
  onRescan,
  onAdd,
  active = true,
}) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), AGO_TICK);
    return () => window.clearInterval(timer);
  }, [active]);

  const attributeTitle = (name: string) => titleOf(attributes, name);
  const compared = attributes.included.map((attribute) => attribute.name);

  return (
    <div className="space-y-(--sp-rung)">
      <p className="flex flex-wrap items-center gap-x-(--sp-inline) text-xs text-neutral-600">
        <span>{scannedAgo(scannedAt, now)}</span>
        {/* Stale, the alert below carries the one Rescan. */}
        {onRescan && !stale && (
          <>
            <span aria-hidden="true">·</span>
            <TextLink size="sm" onClick={onRescan}>
              Rescan
            </TextLink>
          </>
        )}
      </p>

      {stale && (
        <AlertMessage
          message={{
            type: 'info',
            text: 'Memberships were added after this scan, so it no longer describes Okta. Rescan before acting on these groups again.',
          }}
          action={onRescan ? { label: 'Rescan', onClick: onRescan } : undefined}
        />
      )}

      {results.directCount === 0 ? (
        <DetailSection>
          <p className="text-sm text-neutral-700">No one is assigned {appLabel} individually.</p>
        </DetailSection>
      ) : results.kind === 'withheld' ? (
        <DetailSection title="Configurations">
          <div className="space-y-(--sp-field)">
            <p className="text-sm text-neutral-700">{withheldText(results.reason)}</p>
            <ClusterList
              rows={results.clusters}
              label="Individual assignments, by configuration"
              attributeTitle={attributeTitle}
            />
          </div>
        </DetailSection>
      ) : (
        <>
          <p className="text-sm text-neutral-700" data-testid="profiles-standing">
            {standingText(results)}
          </p>
          {results.covered.length > 0 && (
            <CoveredSection
              appLabel={appLabel}
              sets={results.covered}
              count={results.coveredCount}
              resolveGroupName={resolveGroupName}
              convert={convert}
            />
          )}
          {results.fits.length > 0 && (
            <FitGroupsSection
              fits={results.fits}
              count={results.fitCount}
              resolveGroupName={resolveGroupName}
              attributeTitle={attributeTitle}
              onAdd={stale ? undefined : onAdd}
            />
          )}
          {(results.nearCount + results.noFitCount > 0 || results.withheld.length > 0) && (
            <CantMoveSection
              near={results.near}
              nearCount={results.nearCount}
              noFit={results.noFit}
              noFitCount={results.noFitCount}
              withheld={results.withheld}
              compared={compared}
              resolveGroupName={resolveGroupName}
              attributeTitle={attributeTitle}
            />
          )}
        </>
      )}

      <ComparedAttributes attributes={attributes} mappingSplit={mappingSplit} />
    </div>
  );
};

export default ProfileResultsView;
