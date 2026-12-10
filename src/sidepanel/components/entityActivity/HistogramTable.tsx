/**
 * @module sidepanel/components/entityActivity/HistogramTable
 * @description Timeline A for a screen reader: one row per bucket that holds an event, with
 * its range, events, refused and notable counts. A count not read is left blank.
 *
 * @see docs/activity.md
 */
import React, { useMemo } from 'react';
import { histogramRows, perText, type Histogram } from '../../activity/activityHistogram';
import { formatMoment } from '../../../shared/utils/dateFormat';

/** Props for {@link HistogramTable}. */
export interface HistogramTableProps {
  histogram: Histogram;
}

const cell = (n: number | null) => (n === null ? '' : n.toLocaleString());

/** The table. */
const HistogramTable: React.FC<HistogramTableProps> = ({ histogram: h }) => {
  const rows = useMemo(() => histogramRows(h), [h]);
  return (
    <table className="sr-only">
      <caption>
        {`Events ${perText(h.size)}`}
        {h.unread ? `; not read before ${formatMoment(h.unread.to)}` : ''}
      </caption>
      <thead>
        <tr>
          <th scope="col">From</th>
          <th scope="col">To</th>
          <th scope="col">Events</th>
          <th scope="col">Refused</th>
          <th scope="col">Notable</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.from}>
            <td>{formatMoment(row.from)}</td>
            <td>{formatMoment(row.to)}</td>
            <td>{row.partial ? 'Not read' : cell(row.events)}</td>
            <td>{cell(row.refused)}</td>
            <td>{cell(row.tier1)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

export default React.memo(HistogramTable);
