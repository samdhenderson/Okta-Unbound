/**
 * @module guide/show/Show
 * @description The opening band of a chapter: a headline, and the panel on a lit stage stepping
 * through a scripted sequence of poses.
 *
 * @remarks
 * - The words come from the registry (`chapters.ts`), so a chapter cannot mislabel itself. The
 *   chapter supplies only its beats and a render function from beat index to the stage's
 *   contents. Every no-motion path lands on the last beat, so the final pose is also the
 *   still.
 * - On the guide page a framed show is scrubbed: a tall track with the headline and stage
 *   pinned inside it, and the beat follows the reader's scroll (`useShowPlayer`).
 *   `BeatScrubber` under the stage says where the reader is in it and takes them to any beat.
 *   Where the stylesheet does not scrub (Storybook, reduced motion) the beats step on a timer
 *   and the caption line stands in.
 * - The stage is fitted to the room its pin has (`FitBox`), so a reader never scrolls through
 *   a frame to reach the rest of the product.
 * - A show with no `stageLabel` has no frame at all and takes two screens: the title alone,
 *   then the pieces alone, each fitted by the same `FitBox`. The welcome overture is that
 *   shape, because what it shows is the guide's own contents rather than the product in a box.
 * - The overture takes a third screen by passing `opening`: a greeting the reader lands on,
 *   then the title card, which plays when it is scrolled to.
 * - The caption names what the current beat shows, and swaps with a rise-in on each beat. It
 *   is not a live region: nothing here answers an action of the reader's, and the prose below
 *   says the same things in full.
 * - `data-show-state` is for stories: a play waits for `done` before it looks.
 *
 * @see docs/guide.md
 */
import React from 'react';
import { chapterById, type ChapterId } from '../chapters';
import { standingOf } from '../status';
import FitBox from '../shell/FitBox';
import Stage from '../shell/Stage';
import StatusChip from '../shell/StatusChip';
import Headline from './Headline';
import BeatScrubber from './BeatScrubber';
import { type Beat, useShowPlayer } from './useShowPlayer';

export interface ShowProps {
  id: ChapterId;
  /** The poses, in order. The last one is the still. */
  beats: ReadonlyArray<Beat>;
  /** Strip label on the stage, e.g. "Users". Omitted: no frame, one column. */
  stageLabel?: string;
  /** A floor for the frame, so a beat that opens a modal has room. */
  minHeight?: number;
  /** The overture uses the larger display size. */
  hero?: boolean;
  /**
   * The overture's two extra screens, frameless shows only. `greeting` is the
   * screen a reader lands on and `card` is the title, which plays when they
   * scroll to it. Given these, the card draws the title (the mark's lockup), so
   * the registry headline is carried here only as the screen's accessible name.
   *
   * `mark` is the same title where the card cannot go. The card is landscape;
   * narrow it is hidden and the headline below is the plain display type it
   * would have drawn, so the mark stands above that headline and is the part
   * of the card a phone can hold. Which of the two appears is the
   * stylesheet's to say, so both are always rendered.
   */
  opening?: { greeting: React.ReactNode; card: React.ReactNode; mark?: React.ReactNode };
  /** The stage's contents for a beat. */
  children: (beat: number) => React.ReactNode;
}

const Show: React.FC<ShowProps> = ({
  id,
  beats,
  stageLabel,
  minHeight,
  hero,
  opening,
  children,
}) => {
  const def = chapterById(id);
  const standing = standingOf(id);
  const {
    beat,
    state,
    ref: watch,
    trackRef,
    scrubbing,
    seek,
  } = useShowPlayer(
    beats.length,
    beats.map((b) => b.hold),
  );
  const caption = beats[beat]?.caption ?? '';

  const words = (
    <div className="guide-show-words flex min-w-0 flex-col justify-center gap-6">
      <p className="guide-eyebrow flex flex-wrap items-center gap-3 text-sm text-neutral-600">
        <span>{def.title}</span>
        {standing ? <StatusChip status={standing.status} /> : null}
      </p>
      <Headline
        id={`show-${id}`}
        size={hero ? 'hero' : 'chapter'}
        text={def.headline}
        subline={def.subline}
      />
    </div>
  );

  const line = (
    <p className="guide-caption h-6 text-sm leading-6 text-neutral-600" data-testid="guide-caption">
      <span key={beat} className="inline-block animate-rise-in">
        {caption}
      </span>
    </p>
  );

  // One frame, or none. The frameless shape is the welcome overture's: two
  // screens, the title and then the pieces.
  return stageLabel ? (
    <section
      className="guide-show guide-show-framed"
      aria-labelledby={`show-${id}`}
      data-show-state={state}
      style={{ '--guide-beats': beats.length } as React.CSSProperties}
    >
      {/* The track is as tall as the show has beats (`guide.css`) and the pin
          holds the headline and the stage still inside it, so the reader's
          scroll steps the beats. Unscrubbed, both are plain boxes. */}
      <div ref={trackRef} className="guide-show-track">
        <div className="guide-show-pin">
          <div className="flex min-w-0 flex-col justify-center">{words}</div>
          <div className="flex min-h-0 min-w-0 flex-col items-stretch gap-4">
            <FitBox className="guide-stage-lens min-h-0 flex-1">
              <Stage label={stageLabel} minHeight={minHeight} lit stageRef={watch}>
                {children(beat)}
              </Stage>
            </FitBox>
            {scrubbing ? (
              <BeatScrubber beats={beats} beat={beat} seek={seek} />
            ) : (
              <div className="flex justify-center">{line}</div>
            )}
          </div>
        </div>
      </div>
    </section>
  ) : (
    // Frameless, and in two screens: the title takes the first on its own and
    // the pieces take the second, with the caption under them. Both hold the
    // same left edge, so scrolling between them moves the content down the
    // page without moving it across.
    <>
      {opening ? (
        <>
          {/* A plain div, not a section: the greeting is the chapter opening
              rather than a region of its own, and a second landmark named for
              the chapter would collide with the one the contents carry. */}
          <div className="guide-show flex flex-col justify-center">
            <div className="max-w-(--guide-prose-w)">{opening.greeting}</div>
          </div>
          <section
            className="guide-show guide-show-card flex flex-col justify-center gap-6"
            aria-labelledby={`show-${id}`}
          >
            {/* Narrow only: the mark building itself above the sentence. */}
            {opening.mark}
            {/* Wide, the card draws the title and this is only its
                accessible name. Narrow, where the card does not appear, this is
                the sentence, in plain display type. */}
            <h2
              id={`show-${id}`}
              className="text-4xl font-semibold leading-none tracking-tight text-balance text-neutral-900 sm:text-5xl lg:sr-only"
            >
              {def.headline}
            </h2>
            {opening.card}
          </section>
        </>
      ) : (
        <section className="guide-show flex flex-col justify-center" aria-labelledby={`show-${id}`}>
          <div className="max-w-(--guide-prose-w)">{words}</div>
        </section>
      )}
      <section
        className="guide-show guide-show-pieces flex flex-col justify-center gap-6"
        aria-label={def.title}
        data-show-state={state}
      >
        <FitBox align="start" className="min-h-0 w-full flex-1">
          <div ref={watch}>{children(beat)}</div>
        </FitBox>
        {line}
      </section>
    </>
  );
};

export default Show;
