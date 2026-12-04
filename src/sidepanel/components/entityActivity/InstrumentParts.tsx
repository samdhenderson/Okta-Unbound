/**
 * @module sidepanel/components/entityActivity/InstrumentParts
 * @description The Activity instrument's pieces: the axis, one lane (its label,
 * its unread hatch, and the glyphs drawn on it), the jump buttons, and the
 * table that states every mark for a screen reader. Glyphs and rings are in
 * `InstrumentGlyphs`.
 */
import React from 'react';
import { Button } from '../shared';
import {
  axisLabels,
  fitLabel,
  INSTRUMENT_AXIS_H,
  INSTRUMENT_LANE_H,
  INSTRUMENT_MARK_H as MARK_H,
  instrumentLaneMid,
  instrumentWhen,
  type InstrumentJump,
  type InstrumentLane,
  type InstrumentTick,
  type TimeRange,
} from '../../activity/instrument';

const AXIS_H = INSTRUMENT_AXIS_H;
const LANE_H = INSTRUMENT_LANE_H;
/** A date label's width, px, for anchoring the last one inside the plot. */
const DATE_LABEL_PX = 44;
/** The narrowest unread stretch that is labelled in words, px. */
const NOT_READ_LABEL_PX = 56;

/**
 * Gridlines and date labels. A label is drawn only where the last one leaves it
 * room, and the last is anchored inside the plot.
 */
export const InstrumentAxis: React.FC<{
  ticks: readonly InstrumentTick[];
  xOf: (at: number) => number;
  width: number;
  height: number;
}> = ({ ticks, xOf, width, height }) => {
  const shown = new Set(
    axisLabels(
      ticks.map((tick) => (tick.labelled ? xOf(tick.at) : null)),
      width,
      DATE_LABEL_PX,
    ),
  );
  return (
    <>
      {ticks.map((tick, i) => {
        const x = xOf(tick.at);
        const end = x + DATE_LABEL_PX > width;
        return (
          <g key={tick.at}>
            <line x1={x} x2={x} y1={AXIS_H - 4} y2={height} stroke="var(--color-neutral-100)" />
            {shown.has(i) && (
              <text
                x={end ? x - 3 : x + 3}
                y={10}
                textAnchor={end ? 'end' : 'start'}
                fontSize="11"
                fill="var(--color-neutral-600)"
              >
                {tick.label}
              </text>
            )}
          </g>
        );
      })}
    </>
  );
};

/** One lane: its label (cut to fit, whole on hover), its unread hatch, then its glyphs. */
export const InstrumentLaneRow: React.FC<{
  lane: InstrumentLane;
  index: number;
  unread: readonly TimeRange[];
  xOf: (at: number) => number;
  width: number;
  hatchId: string;
  /** The lane's glyphs, drawn over the hatch and under its *Not read* label. */
  children?: React.ReactNode;
}> = ({ lane, index, unread, xOf, width, hatchId, children }) => {
  const top = AXIS_H + index * LANE_H;
  const mid = instrumentLaneMid(index);
  const widest = [...unread].sort((a, b) => xOf(b.to) - xOf(b.from) - (xOf(a.to) - xOf(a.from)))[0];
  return (
    <g>
      <text x={0} y={top + 10} fontSize="11" fontWeight="600" fill="var(--color-neutral-700)">
        <title>{lane.label}</title>
        {fitLabel(lane.label, width)}
      </text>
      <line x1={0} x2={width} y1={mid} y2={mid} stroke="var(--color-neutral-100)" />
      {unread.map((range) => (
        <rect
          key={range.from}
          x={xOf(range.from)}
          y={mid - MARK_H / 2}
          width={Math.max(1, xOf(range.to) - xOf(range.from))}
          height={MARK_H}
          fill={`url(#${hatchId})`}
        />
      ))}
      {children}
      {widest && xOf(widest.to) - xOf(widest.from) >= NOT_READ_LABEL_PX && (
        <text
          x={(xOf(widest.from) + xOf(widest.to)) / 2}
          y={mid + 4}
          textAnchor="middle"
          fontSize="11"
          fontWeight="600"
          fill="var(--color-neutral-700)"
          style={{ paintOrder: 'stroke', stroke: 'var(--color-neutral-50)', strokeWidth: 4 }}
        >
          Not read
        </text>
      )}
    </g>
  );
};

/**
 * Every mark, by lane, as a table no one sees but a screen reader. The clip sits
 * on a wrapper: a table ignores `sr-only`'s 1px width and would widen the panel.
 */
export const InstrumentTable: React.FC<{ title: string; lanes: readonly InstrumentLane[] }> = ({
  title,
  lanes,
}) => (
  <div className="sr-only">
    <table>
      <caption>{title}</caption>
      <thead>
        <tr>
          <th scope="col">Lane</th>
          <th scope="col">When</th>
          <th scope="col">What</th>
        </tr>
      </thead>
      <tbody>
        {lanes.flatMap((lane) => [
          ...lane.marks.map((mark) => (
            <tr key={`${lane.key}-${mark.key}`}>
              <th scope="row">{lane.label}</th>
              <td>
                {mark.kind === 'span'
                  ? `${instrumentWhen(mark.from)} to ${instrumentWhen(mark.to)}`
                  : instrumentWhen(mark.at)}
              </td>
              <td>{mark.label}</td>
            </tr>
          )),
          ...(lane.unread ?? []).map((range) => (
            <tr key={`${lane.key}-unread-${range.from}`}>
              <th scope="row">{lane.label}</th>
              <td>{`${instrumentWhen(range.from)} to ${instrumentWhen(range.to)}`}</td>
              <td>Not read</td>
            </tr>
          )),
        ])}
      </tbody>
    </table>
  </div>
);

/** The named moments the playhead can jump to, as one group of quiet buttons. */
export const InstrumentJumps: React.FC<{
  jumps: readonly InstrumentJump[];
  onJump: (jump: InstrumentJump) => void;
}> = ({ jumps, onJump }) =>
  jumps.length === 0 ? null : (
    <div role="group" aria-label="Jump to" className="flex flex-wrap gap-1">
      {jumps.map((target) => (
        <Button
          key={`${target.label}-${target.at}`}
          variant="ghost"
          size="sm"
          onClick={() => onJump(target)}
        >
          {target.label}
        </Button>
      ))}
    </div>
  );
