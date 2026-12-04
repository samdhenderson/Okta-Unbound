/**
 * @module sidepanel/components/entityActivity/InstrumentPlot
 * @description The Activity instrument's drawing: the axis, each lane with its
 * unread hatch and its stops, the dashed hairline and ring on a stop a list row
 * points at, the hover and selection rings, and the playhead. Purely drawn and
 * `aria-hidden`: the slider around it states the selection, and the table under
 * it every mark.
 */
import React from 'react';
import {
  INSTRUMENT_AXIS_H as AXIS_H,
  instrumentLaneMid as laneMid,
  type InstrumentLane,
  type InstrumentTick,
  type TimeRange,
} from '../../activity/instrument';
import type { InstrumentStop } from '../../activity/instrumentStops';
import { InstrumentAxis, InstrumentLaneRow } from './InstrumentParts';
import { InstrumentStopGlyph, InstrumentStopRing, type StopRingKind } from './InstrumentGlyphs';

/** A ring drawn round a stop. */
export interface PlotRing {
  stop: InstrumentStop;
  kind: StopRingKind;
}

/** Props for {@link InstrumentPlot}. */
export interface InstrumentPlotProps {
  /** The measured width, px. */
  width: number;
  height: number;
  /** The id of the unread hatch pattern, unique per instrument. */
  hatchId: string;
  ticks: readonly InstrumentTick[];
  xOf: (at: number) => number;
  lanes: readonly InstrumentLane[];
  stops: readonly InstrumentStop[];
  /** Unread ranges for a lane that states none of its own. */
  defaultUnread: readonly TimeRange[];
  /** Stops a list row points at: a dashed hairline through each. */
  pointed: readonly InstrumentStop[];
  /** Rings, drawn in order (the selection last, on top). */
  rings: readonly PlotRing[];
  playhead: number;
  /** A drag is moving the playhead: it follows without easing. */
  scrubbing: boolean;
}

/** The plot. */
const InstrumentPlot: React.FC<InstrumentPlotProps> = ({
  width,
  height,
  hatchId,
  ticks,
  xOf,
  lanes,
  stops,
  defaultUnread,
  pointed,
  rings,
  playhead,
  scrubbing,
}) => (
  <svg width={width} height={height} aria-hidden="true" className="absolute inset-0">
    <defs>
      <pattern
        id={hatchId}
        width="6"
        height="6"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width="6" height="6" fill="var(--color-neutral-50)" />
        <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-neutral-300)" strokeWidth="2" />
      </pattern>
    </defs>
    <InstrumentAxis ticks={ticks} xOf={xOf} width={width} height={height} />
    {lanes.map((lane, laneIndex) => {
      const onLane = stops.filter((stop) => stop.laneIndex === laneIndex);
      const sorted = [...onLane].sort((a, b) => a.x0 - b.x0);
      return (
        <InstrumentLaneRow
          key={lane.key}
          lane={lane}
          index={laneIndex}
          unread={lane.unread ?? defaultUnread}
          xOf={xOf}
          width={width}
          hatchId={hatchId}
        >
          {sorted.map((stop, i) => (
            <InstrumentStopGlyph
              key={stop.key}
              stop={stop}
              xOf={xOf}
              mid={laneMid(laneIndex)}
              nextX0={sorted[i + 1]?.x0 ?? null}
            />
          ))}
        </InstrumentLaneRow>
      );
    })}
    {pointed.map((stop) => (
      <line
        key={`pointed-${stop.key}`}
        x1={stop.cx}
        x2={stop.cx}
        y1={AXIS_H - 6}
        y2={height}
        stroke="var(--color-neutral-700)"
        strokeDasharray="3 3"
      />
    ))}
    {rings.map(({ stop, kind }) => (
      <InstrumentStopRing
        key={`${kind}-${stop.key}`}
        stop={stop}
        mid={laneMid(stop.laneIndex)}
        kind={kind}
      />
    ))}
    <g
      style={{ transform: `translateX(${xOf(playhead)}px)` }}
      className={
        !scrubbing ? 'transition-transform duration-(--dur-quick) ease-(--ease-standard)' : ''
      }
    >
      <line
        x1={0}
        x2={0}
        y1={AXIS_H - 6}
        y2={height}
        stroke="var(--color-neutral-900)"
        strokeWidth={2}
      />
      <circle cx={0} cy={AXIS_H - 6} r={4} fill="var(--color-neutral-900)" />
    </g>
  </svg>
);

export default InstrumentPlot;
