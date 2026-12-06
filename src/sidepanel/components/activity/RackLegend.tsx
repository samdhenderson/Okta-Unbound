/**
 * @module sidepanel/components/activity/RackLegend
 * @description The key to the bucket rack's lanes: what each fill, dash and hatch on a
 * track means.
 *
 * @remarks
 * - A lane's label line names the state of that lane. The legend names the vocabulary
 *   once, so six lanes can be read by shape in one look.
 * - The legend also carries the one thing no single lane can say: a pale tail is headroom,
 *   not absence.
 * - Each swatch is `aria-hidden`. The text beside it carries the meaning, since every
 *   magnitude it keys is already in each lane's accessible name.
 * - The patterns it names are defined in `./hatches`.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { COOLDOWN_HATCH, QUEUED_DASHES, UNKNOWN_HATCH } from './hatches';

/** One swatch-and-label pair. */
const Key: React.FC<{
  /** What the swatch says. Two words at most. This is a key, not a sentence. */
  label: string;
  /** Tailwind classes for the swatch's ground. */
  className?: string;
  /** Inline style for the swatch, used for the token-built gradients. */
  style?: React.CSSProperties;
}> = ({ label, className = '', style }) => (
  <span className="flex shrink-0 items-center gap-1">
    <span
      aria-hidden="true"
      className={`h-2 w-4 shrink-0 rounded-full ${className}`}
      style={style}
    />
    <span>{label}</span>
  </span>
);

/**
 * Render the rack's key. Wraps rather than scrolls: on a narrow panel it becomes
 * two short rows, where a horizontal scroller would hide half the vocabulary.
 */
const RackLegend: React.FC = () => (
  <div
    data-testid="activity-rack-legend"
    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-(--sp-gutter) pt-1.5 text-xs text-neutral-500"
  >
    <Key label="running" className="bg-primary" />
    <Key label="queued" style={{ backgroundImage: QUEUED_DASHES }} />
    <Key label="budget remaining" className="bg-primary-light" />
    <Key label="cooling down" style={{ backgroundImage: COOLDOWN_HATCH }} />
    <Key label="at rest" className="bg-neutral-100" />
    <Key
      label="budget unknown"
      className="bg-neutral-50"
      style={{ backgroundImage: UNKNOWN_HATCH }}
    />
  </div>
);

export default RackLegend;
