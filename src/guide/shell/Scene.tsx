/**
 * @module guide/shell/Scene
 * @description One stage and its legend, side by side: the unit a chapter is built from, and
 * the only unit.
 *
 * @remarks
 * - A scene is a heading, a sentence or two, the panel, the numbered sentences that explain
 *   it, and anything left to say afterwards. It stacks to one column when the page is narrow.
 * - Everything a chapter says belongs to a scene. A paragraph standing between two scenes would
 *   get no heading, no place in the contents, and a screen of its own to be stranded on, so
 *   prose that leads into a feature is that scene's `intro` and prose that follows from it is
 *   its `outro`.
 * - The stage is bare unless `stageLabel` is given, which is the rarer case (`Stage`).
 * - Arrival order is heading, stage, then the legend rows one by one, so the numbers appear
 *   after the things they point at. The stage and legend carry their own leads (`guide.css`),
 *   and a scene below the fold holds them until it scrolls into view (`useRevealOnView`). This
 *   component only lays them out.
 * - A scene is one screen and settles at one screen (`guide.css`). The frame is fitted to the
 *   room the band has (`FitBox`), so whatever a frame's natural height, it is whole without
 *   scrolling through it.
 *
 * @see docs/guide.md
 */
import React, { useCallback, useState } from 'react';
import FitBox from './FitBox';
import Stage from './Stage';
import { Legend, type LegendItem } from './Callout';
import { useRevealOnView } from './useRevealOnView';
import { sceneHeadingId, sceneId, useRegisterScene } from './sceneRegistry';

export interface SceneProps {
  /** Scene heading, in Title Case and as short as it can be, e.g. "Search". */
  title: string;
  /**
   * Short strip label for the stage, e.g. "Users". Given, the stage wears its
   * box; omit it unless the frame is doing work (`Stage`).
   */
  stageLabel?: string;
  /** The real UI, with `Marker`s where the legend points. */
  children: React.ReactNode;
  /** The numbered sentences. Row one is marker one. */
  legend: ReadonlyArray<LegendItem>;
  /** A sentence or two above the frame. Optional. */
  intro?: React.ReactNode;
  /** What is left to say once the reader has the frame. Optional. */
  outro?: React.ReactNode;
  /** Passed to the stage: a floor for frames that open a modal or scroll. */
  minHeight?: number;
}

const Scene: React.FC<SceneProps> = ({
  title,
  stageLabel,
  children,
  legend,
  intro,
  outro,
  minHeight,
}) => {
  const reveal = useRevealOnView();
  const heading = sceneHeadingId(title);
  const id = sceneId(title);
  const [element, setElement] = useState<HTMLElement | null>(null);
  useRegisterScene({ id, title }, element);
  const ref = useCallback(
    (node: HTMLElement | null) => {
      reveal(node);
      setElement(node);
    },
    [reveal],
  );
  return (
    <section
      ref={ref}
      id={id}
      className="guide-scene flex flex-col gap-5"
      aria-labelledby={heading}
    >
      <div className="flex max-w-(--guide-prose-w) flex-col gap-1.5">
        <h3 id={heading} className="text-lg font-semibold tracking-tight text-neutral-900">
          {title}
        </h3>
        {intro ? <p className="text-sm leading-relaxed text-neutral-700">{intro}</p> : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 lg:flex-row lg:items-stretch lg:gap-8">
        <FitBox className="w-full lg:w-(--guide-frame-w) lg:shrink-0">
          <Stage label={stageLabel} minHeight={minHeight}>
            {children}
          </Stage>
        </FitBox>
        <div className="flex min-w-0 flex-col gap-4 lg:flex-1 lg:self-center lg:pt-3">
          <Legend items={legend} />
          {outro ? (
            <p className="max-w-(--guide-prose-w) text-sm leading-relaxed text-neutral-700">
              {outro}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
};

export default Scene;
