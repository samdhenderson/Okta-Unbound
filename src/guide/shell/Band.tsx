/**
 * @module guide/shell/Band
 * @description A section of a chapter that is words alone: a heading and its prose, with no
 * frame.
 *
 * @remarks
 * - The same contract as `Scene` minus the panel: a heading, a place in the contents, and
 *   one screen to itself. A band and a scene register with the same registry and read the
 *   same way in the dock.
 * - Use it where there is nothing to show, such as how to open the panel, what is in the
 *   guide, or an invitation to file an issue. Prose that leads into a feature is not a
 *   band; it is that scene's `intro`.
 *
 * @see docs/guide.md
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
