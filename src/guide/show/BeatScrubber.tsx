/**
 * @module guide/show/BeatScrubber
 * @description Where a scrubbed show is, and a way to any of its beats.
 *
 * @remarks
 * - Under the stage: the current beat's caption, a thin bar that fills with the page's
 *   progress through the show, and one stop per beat on that bar. `useShowPlayer` writes the
 *   progress as `--guide-show-p` straight onto the track, so the bar moves every frame without
 *   a render.
 * - A stop is an in-page link that scrolls to that beat.
 * - Before the first scroll a cue says to scroll. It leaves once the show has moved, and
 *   returns if the reader scrolls all the way back.
 *
 * @see docs/guide.md
 */
import React from 'react';
import Icon from '../../sidepanel/components/shared/Icon';
import { type Beat, beatStart, beatWeights } from './useShowPlayer';

export interface BeatScrubberProps {
  beats: ReadonlyArray<Beat>;
  /** The beat on the stage. */
  beat: number;
  /** Scroll to a beat. */
  seek: (beat: number) => void;
}

const STOP =
  'guide-scrubber-stop absolute top-1/2 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

const BeatScrubber: React.FC<BeatScrubberProps> = ({ beats, beat, seek }) => {
  const weights = beatWeights(
    beats.length,
    beats.map((b) => b.hold),
  );
  return (
    <div className="guide-scrubber mx-auto flex w-full max-w-md flex-col items-center gap-3">
      <p
        className="guide-caption min-h-6 text-center text-sm leading-6 text-neutral-700"
        data-testid="guide-caption"
      >
        <span key={beat} className="inline-block animate-rise-in">
          {beats[beat]?.caption ?? ''}
        </span>
      </p>
      <div className="relative h-1 w-full rounded-full bg-neutral-200">
        <div
          aria-hidden="true"
          className="guide-scrubber-fill absolute inset-0 rounded-full bg-primary"
        />
        {beats.map((b, index) => (
          <a
            key={index}
            href={`#beat-${index + 1}`}
            className={STOP}
            style={{ left: `${beatStart(index, weights) * 100}%` }}
            aria-label={`Step ${index + 1} of ${beats.length}: ${b.caption}`}
            aria-current={index === beat ? 'step' : undefined}
            onClick={(event) => {
              event.preventDefault();
              seek(index);
            }}
          >
            <span
              aria-hidden="true"
              className="guide-scrubber-dot block h-2.5 w-2.5 rounded-full border-2"
              data-reached={index <= beat || undefined}
            />
          </a>
        ))}
      </div>
      <p
        className="guide-scroll-cue flex items-center gap-1.5 text-xs font-medium text-neutral-600"
        aria-hidden="true"
      >
        Scroll to play
        <Icon type="chevron-down" size="xs" className="guide-scroll-cue-chevron" />
      </p>
    </div>
  );
};

export default BeatScrubber;
