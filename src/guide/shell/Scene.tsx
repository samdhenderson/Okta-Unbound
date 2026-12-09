/**
 * @module guide/shell/Scene
 * @description One feature: its heading, the panel, and the steps that explain it, told as the
 * reader scrolls. It is the unit a chapter is built from, and the only unit.
 *
 * @remarks
 * - A scene is a heading, a sentence or two, the panel, the numbered steps, and anything left
 *   to say afterwards.
 * - Everything a chapter says belongs to a scene. A paragraph standing between two scenes would
 *   get no heading and no place in the contents, so prose that leads into a feature is that
 *   scene's `intro` and prose that follows from it is its `outro`.
 * - The heading travels with its feature: it sits directly above the frame and the steps.
 * - The heading, intro, steps and outro are one rail, so they can pin together. Narrow, the rail
 *   dissolves (`display: contents`) and the frame is ordered between the heading and the steps.
 * - A scene with several steps is told by scrolling (`useSceneSteps`). Where both fit, the frame
 *   and the rail pin side by side and the scroll walks the steps. Otherwise one half pins and
 *   the other passes it. Pointing at a step lights it whatever the scroll.
 * - The stage is bare unless `stageLabel` is given, which is the rarer case (`Stage`). A frame
 *   is fitted to the room its pin has (`FitBox`).
 *
 * @see docs/guide.md
 */
import React, { useCallback, useState } from 'react';
import FitBox from './FitBox';
import Stage from './Stage';
import Spotlight from './Spotlight';
import { Legend, type LegendItem } from './Callout';
import { useRevealOnView } from './useRevealOnView';
import { useSceneSteps } from './useSceneSteps';
import { sceneHeadingId, sceneId, useRegisterScene } from './sceneRegistry';

export interface SceneProps {
  /** Scene heading, in Title Case and as short as it can be, e.g. "Search". */
  title: string;
  /**
   * Short strip label for the stage, e.g. "Users". Given, the stage wears its
   * box; omit it unless the frame is doing work (`Stage`).
   */
  stageLabel?: string;
  /** The real UI, with `Marker`s around what the steps describe. */
  children: React.ReactNode;
  /** The numbered steps. Row one is marker one. */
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
  const [figure, setFigure] = useState<HTMLElement | null>(null);
  useRegisterScene({ id, title }, element);
  const { active, onPoint } = useSceneSteps(element, figure, legend.length);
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
      className="guide-scene flex flex-col gap-6 lg:gap-8"
      aria-labelledby={heading}
      data-steps={legend.length > 1 ? 'many' : 'one'}
      style={{ '--guide-steps': legend.length } as React.CSSProperties}
    >
      <div className="guide-scene-body">
        <div className="guide-scene-rail">
          <header className="guide-scene-head flex max-w-(--guide-prose-w) flex-col gap-2">
            <h3
              id={heading}
              className="guide-scene-title font-semibold tracking-tight text-neutral-900"
            >
              {title}
            </h3>
            {intro ? <p className="guide-scene-intro text-neutral-700">{intro}</p> : null}
          </header>
          <div className="guide-scene-steps flex min-w-0 flex-col gap-6">
            <Legend items={legend} active={active} onPoint={onPoint} />
            {outro ? (
              <p className="guide-scene-outro max-w-(--guide-prose-w) text-neutral-700">{outro}</p>
            ) : null}
          </div>
        </div>
        <div ref={setFigure} className="guide-scene-figure">
          <FitBox className="guide-scene-fit">
            <Stage label={stageLabel} minHeight={minHeight}>
              {children}
            </Stage>
          </FitBox>
          <Spotlight figure={figure} active={active} />
        </div>
      </div>
    </section>
  );
};

export default Scene;
