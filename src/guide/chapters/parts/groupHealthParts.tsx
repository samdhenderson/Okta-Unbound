/**
 * @module guide/chapters/parts/groupHealthParts
 * @description The pieces the Insights scenes stand on: the scan row, the
 * enrollment card with its badges, and the group's action strip.
 * @see docs/guide.md
 */
import React from 'react';
import {
  ActionBar,
  Badge,
  Eyebrow,
  InsightCard,
  SpreadBar,
} from '../../../sidepanel/components/shared';
import MfaScanButton from '../../../sidepanel/components/members/MfaScanButton';
import { mfaEnrollmentSegments } from '../../../sidepanel/components/groups/detail/mfaSpread';
import { mfaSignals } from '../../../sidepanel/components/members/memberAnalytics';
import type { MemberMfaResult, MfaScanStatus } from '../../../shared/types';
import {
  MFA_SIGNAL_VARIANT,
  enrollment,
  groupName,
  members,
  noop,
  scannedLabel,
  stripActions,
} from './groupHealthFixtures';
import { CountLine } from './groupHealthLinked';

/**
 * The scan trigger and the line beside it, as the pane lays them out. Before a
 * scan the line says what one costs; once it has settled it says how far it
 * reached. `results` is `null` until the scan settles, the same shape the pane
 * hands its button.
 */
export const ScanRow: React.FC<{
  results: Map<string, MemberMfaResult> | null;
  status: MfaScanStatus;
}> = ({ results, status }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <p className="min-w-0 flex-1 text-sm text-neutral-600">
      {results
        ? `Scanned ${enrollment.scanned.toLocaleString()} of ${enrollment.total.toLocaleString()} members.`
        : 'Scan each member for enrolled MFA factors, one call per member.'}
    </p>
    <MfaScanButton
      mfaResults={results}
      scanStatus={status}
      memberCount={members.length}
      onScanClick={noop}
    />
  </div>
);

/** The badge pill for one enrollment signal, the pane's treatment. */
const EnrollmentBadges: React.FC = () => {
  const items = mfaSignals(enrollment).map((signal) => (
    <li key={signal.kind}>
      <Badge variant={MFA_SIGNAL_VARIANT[signal.kind]} title={signal.description}>
        {signal.label}
      </Badge>
    </li>
  ));
  return <ul className="flex flex-wrap gap-1.5">{items}</ul>;
};

/**
 * The enrollment card, built from `InsightCard`, `SpreadBar` and `Badge` the
 * way the pane builds it.
 */
export const EnrollmentCard: React.FC = () => (
  <InsightCard
    title={(titleId) => (
      <span id={titleId} className="truncate text-sm font-semibold text-neutral-900">
        Enrollment
      </span>
    )}
    subject="MFA enrollment"
    revealName="bucket breakdown"
    badges={<EnrollmentBadges />}
    headline={
      <>
        <div>
          <SpreadBar
            segments={mfaEnrollmentSegments(enrollment.rows).map(({ row, background }) => ({
              key: row.value,
              background,
              count: row.count,
              title: `${row.label}: ${row.count.toLocaleString()} (${Math.round(row.pct)}%)`,
            }))}
          />
        </div>
        <p className="text-xs text-neutral-600">
          Every member in exactly one bucket, over the {scannedLabel}.
        </p>
      </>
    }
  >
    <ul className="space-y-1">
      {mfaEnrollmentSegments(enrollment.rows).map(({ row, background }, index) => (
        <CountLine
          key={row.value}
          label={row.label}
          count={row.count}
          pct={row.pct}
          swatch={background}
          index={index}
        />
      ))}
    </ul>
  </InsightCard>
);

/**
 * The group's action strip with the filter on: the same descriptors
 * `GroupActionBar` declares, and the tier's note on what the cohort verb acts
 * on. The reader opens the tier.
 */
export const Strip: React.FC = () => (
  <ActionBar
    ariaLabel={`Actions for ${groupName}`}
    sticky={false}
    actions={stripActions}
    expansion={
      <div className="space-y-(--sp-field)">
        <div className="flex items-center justify-between gap-2">
          <Eyebrow>Filtered cohort</Eyebrow>
          <span className="text-xs text-neutral-600">Asks what to set</span>
        </div>
        <span className="block text-xs text-neutral-600">
          Acts on the members matching the Members tab's search and filters, not on the selected
          users. Previous values are recorded for undo, so a cohort larger than that record holds is
          refused whole.
        </span>
      </div>
    }
  />
);
