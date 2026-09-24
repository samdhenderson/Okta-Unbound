/**
 * @module guide/shell/Band
 * @description A section of a chapter that is words alone.
 *
 * The same contract as `Scene` minus the panel: a heading, a place in the
 * contents, and one screen to itself. Everything a chapter says is under a
 * heading a reader can jump to, whether or not there is a frame beside it, so
 * a band and a scene register with the same registry and read the same way in
 * the dock.
 *
 * Use it where there is nothing to show: how to open the panel, what is in
 * the guide, an invitation to file an issue. Prose that leads into a feature
 * is not this; it is that scene's `intro`.
 */
import React, { useCallback, useState } from 'react';
import { useRevealOnView } from './useRevealOnView';
import { sceneHeadingId, sceneId, useRegisterScene } from './sceneRegistry';

export interface BandProps {
  /** Heading, in Title Case and as short as it can be, e.g. "Contents". */
  title: string;
  /** The words, and whatever they need (a list, a link). */
  children: React.ReactNode;
}

const Band: React.FC<BandProps> = ({ title, children }) => {
  const reveal = useRevealOnView();
  const [element, setElement] = useState<HTMLElement | null>(null);
  const id = sceneId(title);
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
      className="guide-scene flex flex-col gap-3"
      aria-labelledby={sceneHeadingId(title)}
    >
      <h3
        id={sceneHeadingId(title)}
        className="text-lg font-semibold tracking-tight text-neutral-900"
      >
        {title}
      </h3>
      {children}
    </section>
  );
};

export default Band;
