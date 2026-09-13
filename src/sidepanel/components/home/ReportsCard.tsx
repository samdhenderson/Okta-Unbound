/**
 * @module sidepanel/components/home/ReportsCard
 * @description Home's fourth region: the questions whose answer is a list of
 * names rather than a number.
 *
 * A sibling of the org card above it; the difference is what pressing a row
 * does. A finding sends you to a filtered list; a report **opens in place**,
 * because the dozen or so groups it names are the whole answer. Every report is
 * a join over rows the snapshot already holds, so opening one costs nothing.
 *
 * The three non-control states are the org card's: a skeleton while the
 * collections are read, and a recessed row with an em dash and a sentence when
 * one was never walked. In that last state the row does not expand — a list of
 * names drawn from a half-read collection is a partial served as complete. A
 * report with **zero** findings is the opposite case and reads as a plain row
 * with nothing to open.
 *
 * The caveat naming what the join cannot see — Workflows, SCIM, an IdP sync, a
 * direct API write — sits inside the opened row, above the names, every time.
 *
 * Group names are tenant data, rendered through React's escaping. This component
 * logs nothing.
 */
import React from 'react';
import Eyebrow from '../shared/Eyebrow';
import Skeleton from '../shared/Skeleton';
import { EntityChoiceRow, type EntityChoice } from './EntityChooser';
import FigureNumber from './FigureNumber';
import MfaCoverageLauncher from './MfaCoverageLauncher';
import { RowDisclosure, RowLines } from './ReportRow';
import type { HomeReport } from './homeReports';
import type { OrgFigureStatus } from './orgFigures';

/** Props for {@link ReportsCard}. */
export interface ReportsCardProps {
  /** The report rows, in display order. */
  reports: HomeReport[];
  /** Open one of the named groups on the Groups tab. */
  onOpenGroup: (groupId: string) => void;
  /**
   * Every group the org snapshot holds, for the MFA launcher's chooser. Already
   * in memory: this card never fetches them.
   */
  groupChoices: EntityChoice[];
  /**
   * Read state of the collection behind {@link ReportsCardProps.groupChoices},
   * deciding whether the launcher offers a chooser, a caveat beside one, or
   * nothing at all.
   */
  groupChoicesStatus: OrgFigureStatus;
  /**
   * Open a group's Insights pane with its MFA-coverage scan armed and un-run. A
   * verb, not a route: this card does not know which pane it lands on.
   */
  onScanGroupMfa: (groupId: string) => void;
}

/** The opened body: the caveat, the names, and — when capped — how many are missing. */
const ReportPanel: React.FC<{
  report: HomeReport;
  onOpenGroup: (id: string) => void;
}> = ({ report, onOpenGroup }) => (
  <>
    <p className="text-xs text-neutral-600">{report.caveat}</p>
    <ul className="mt-2 space-y-px">
      {report.findings.map((finding) => (
        <EntityChoiceRow
          key={finding.id}
          choice={finding}
          actionLabel="Open this group"
          onChoose={onOpenGroup}
        />
      ))}
    </ul>
    {report.value !== null && report.value > report.findings.length && (
      // Stated, never silent: a list cut to its first page would read as the
      // complete answer.
      <p className="mt-2 text-xs text-neutral-600">
        Showing the first {report.findings.length.toLocaleString()} of{' '}
        {report.value.toLocaleString()}.
      </p>
    )}
  </>
);

/**
 * One report row: a disclosure when there is something to open, plain text when
 * there is not.
 */
const Report: React.FC<{ report: HomeReport; onOpenGroup: (id: string) => void }> = ({
  report,
  onOpenGroup,
}) => {
  const labelId = `home-report-${report.key}`;

  if (report.status === 'reading') {
    return (
      <li className="px-(--sp-row-x) py-(--sp-row-y)">
        <Skeleton variant="text" size="sm" width="w-3/4" label={`Reading ${report.label}`} />
      </li>
    );
  }

  // Nothing to open: either no collection can support the answer (em dash,
  // recessed), or the answer is genuinely none.
  if (report.value === null || report.findings.length === 0) {
    return (
      <li
        className={`flex items-stretch gap-3 px-(--sp-row-x) py-(--sp-row-y) ${
          report.value === null ? 'bg-neutral-50' : ''
        }`}
      >
        <FigureNumber value={report.value} />
        <RowLines
          label={report.label}
          note={report.note}
          id={labelId}
          recessed={report.value === null}
          warn={report.status === 'partial'}
        />
      </li>
    );
  }

  return (
    <RowDisclosure
      rowKey={report.key}
      figure={<FigureNumber value={report.value} />}
      label={report.label}
      note={report.note}
      warn={report.status === 'partial'}
    >
      <ReportPanel report={report} onOpenGroup={onOpenGroup} />
    </RowDisclosure>
  );
};

/**
 * Render the reports card.
 *
 * @param props - See {@link ReportsCardProps}.
 */
const ReportsCard: React.FC<ReportsCardProps> = ({
  reports,
  onOpenGroup,
  groupChoices,
  groupChoicesStatus,
  onScanGroupMfa,
}) => (
  <section aria-label="Reports" className="space-y-2">
    <Eyebrow as="h3">Reports</Eyebrow>
    <ul className="divide-y divide-neutral-100 overflow-hidden rounded-md border border-neutral-200 bg-white">
      {reports.map((report) => (
        <Report key={report.key} report={report} onOpenGroup={onOpenGroup} />
      ))}
      {/* Last, and deliberately: the rows above are answers, this one is a
          question the reader has to scope before it can be answered. */}
      <MfaCoverageLauncher
        choices={groupChoices}
        status={groupChoicesStatus}
        onScan={onScanGroupMfa}
      />
    </ul>
  </section>
);

export default ReportsCard;
