/**
 * @module guide/chapters/rules/rulesLinked
 * @description The linked-hover surface: a marked element on a frame and its legend line light together.
 * @see docs/guide.md
 */
import React from 'react';
import type { Bind } from './rulesUseLinked';

/*
 * The linked-hover surface. `data-hot` on the frame-side wrapper drives three
 * things: the wrapped element's outline, the legend line's tint (its own class,
 * below), and the marker dot, which `Marker` renders as the wrapper's next
 * sibling. The dot is reached with a sibling variant rather than a prop, so the
 * shell's contract stays as it is; if `Marker` ever moves its dot, the dot stops
 * lighting and nothing else breaks. The outline paints outside the box and the
 * ring is a shadow, so the element a marker points at stays exactly where it
 * was. All three settle over `--dur-instant`, the colour step, and collapse
 * under reduced motion with every other transition.
 */
const LINKED_FRAME =
  'rounded-md outline outline-2 outline-offset-2 outline-transparent transition-[outline-color] duration-(--dur-instant) ease-(--ease-standard) data-[hot=true]:outline-primary/40 ' +
  '[&+span]:transition-shadow [&+span]:duration-(--dur-instant) [&[data-hot=true]+span]:ring-4 [&[data-hot=true]+span]:ring-primary/25';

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
