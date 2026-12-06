/**
 * @module guide/chapters/rules/rulesLinked
 * @description The linked-hover surface: a marked element on a frame and its legend line light together.
 * @see docs/guide.md
 */
import React from 'react';
import type { Bind } from './rulesUseLinked';

/*
 * The linked-hover surface. `data-hot` on the frame-side wrapper drives two
 * things: the wrapped element's outline and the legend line's tint (its own
 * class, below). The outline paints outside the box, so the element a marker
 * wraps stays exactly where it was. Both settle over `--dur-instant`, the
 * colour step, and collapse under reduced motion with every other transition.
 */
const LINKED_FRAME =
  'rounded-md outline outline-2 outline-offset-2 outline-transparent transition-[outline-color] duration-(--dur-instant) ease-(--ease-standard) data-[hot=true]:outline-primary/40';

/* The legend side: constant padding, so the sentence never shifts when it lights. */
const LINKED_ROW =
  '-mx-2 -my-1 block rounded-md px-2 py-1 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-[hot=true]:bg-primary-light/60';

interface LinkProps {
  /** The marker number this side belongs to. */
  n: number;
  bind: Bind;
  children: React.ReactNode;
}

/** The frame side of a link: wraps the marked element. */
export const Linked: React.FC<LinkProps> = ({ n, bind, children }) => (
  <div {...bind(n)} className={LINKED_FRAME}>
    {children}
  </div>
);

/** The legend side of a link: wraps the sentence. */
export const Row: React.FC<LinkProps> = ({ n, bind, children }) => (
  <span {...bind(n)} className={LINKED_ROW}>
    {children}
  </span>
);
