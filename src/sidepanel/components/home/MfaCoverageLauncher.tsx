/**
 * @module sidepanel/components/home/MfaCoverageLauncher
 * @description Home's third report row, and the only one that is not free: MFA
 * coverage for a group.
 *
 * Coverage costs a factor read per member, so this row inverts the shape of the
 * two above it. Instead of a number with a list behind it, it is a **scope
 * first**: choose a group from the snapshot (zero requests, no search per
 * keystroke), then land on that group's Insights pane with the scan armed and
 * deliberately *not* started, so the cost is visible at both ends.
 *
 * Group names are tenant data, rendered through React's escaping. This module
 * fetches nothing and logs nothing.
 */
import React from 'react';
import Icon from '../shared/Icon';
import Skeleton from '../shared/Skeleton';
import EntityChooser, { type EntityChoice } from './EntityChooser';
import { RowDisclosure, RowLines } from './ReportRow';
import { MFA_PARTIAL_NOTE, MFA_SCAN_CAVEAT, MFA_UNAVAILABLE_NOTE } from './homeReports';
import type { OrgFigureStatus } from './orgFigures';

/** Props for {@link MfaCoverageLauncher}. */
export interface MfaCoverageLauncherProps {
  /** Every group the org snapshot holds, already in memory. */
  choices: EntityChoice[];
  /** Read state of the collection behind {@link MfaCoverageLauncherProps.choices}. */
  status: OrgFigureStatus;
  /** Open the chosen group's Insights pane with its scan armed and un-run. */
  onScan: (groupId: string) => void;
}

/**
 * The left column when a row heads a launcher rather than a count. A glyph, not
 * an em dash: the dash means "no collection can support a number", and this
 * answer is not missing, it is unasked. Sized to the same `2.6ch` column
 * {@link FigureNumber} reserves.
 */
const LauncherGlyph: React.FC = () => (
  <span className="flex shrink-0 items-center self-stretch">
    <span className="flex min-w-[2.6ch] justify-end">
      <Icon type="shield" size="lg" className="text-neutral-400" />
    </span>
  </span>
);

/**
 * The MFA-coverage launcher: the card's one row whose answer is not free.
 *
 * @param props - See {@link MfaCoverageLauncherProps}.
 */
const MfaCoverageLauncher: React.FC<MfaCoverageLauncherProps> = ({ choices, status, onScan }) => {
  if (status === 'reading') {
    return (
      <li className="px-(--sp-row-x) py-(--sp-row-y)">
        <Skeleton variant="text" size="sm" width="w-3/4" label="Reading groups" />
      </li>
    );
  }

  // Recessed and inert rather than an empty chooser: a filter field over zero
  // rows reads as "this org has no groups".
  if (status === 'unavailable' || choices.length === 0) {
    return (
      <li className="flex items-stretch gap-3 bg-neutral-50 px-(--sp-row-x) py-(--sp-row-y)">
        <LauncherGlyph />
        <RowLines
          label="MFA coverage for a group"
          note={MFA_UNAVAILABLE_NOTE}
          id="home-report-mfa-coverage"
          recessed
        />
      </li>
    );
  }

  return (
    <RowDisclosure
      rowKey="mfa-coverage"
      figure={<LauncherGlyph />}
      label="MFA coverage for a group"
      note="Pick a group — nothing is read until you do."
      warn={status === 'partial'}
    >
      <p className="text-xs text-neutral-600">{MFA_SCAN_CAVEAT}</p>
      {status === 'partial' && <p className="mt-1 text-xs text-warning-text">{MFA_PARTIAL_NOTE}</p>}
      <div className="mt-2">
        <EntityChooser
          choices={choices}
          filterLabel="Filter groups"
          actionLabel="Scan MFA coverage for this group"
          onChoose={onScan}
          emptyLabel="No group matches that name."
        />
      </div>
    </RowDisclosure>
  );
};

export default MfaCoverageLauncher;
