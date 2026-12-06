/**
 * @module guide/chapters/parts/userProfileLinked
 * @description The linked-hover surface of the user profile scenes: the frame
 * side that wraps a marked element and the legend side that wraps its sentence.
 *
 * @see docs/guide.md
 */
import React from 'react';
import type { Bind } from './userProfileUseLinked';

/*
 * The linked-hover surface. `data-hot` on the wrapper drives three things:
 * the wrapped element's outline, the legend row's tint (its own class, below),
 * and the marker dot, which `Marker` renders as the wrapper's next sibling. That
 * last one is reached with a sibling variant rather than a prop, so the shell's
 * contract stays as it is; if `Marker` ever moves its dot, the dot simply stops
 * lighting and nothing else breaks. All three settle over `--dur-instant`, the
 * colour step, and collapse under reduced motion with every other transition.
 */
const LINKED_FRAME =
  'rounded-md outline outline-2 outline-offset-2 outline-transparent transition-[outline-color] duration-(--dur-instant) ease-(--ease-standard) data-[hot=true]:outline-primary/40 ' +
  '[&+span]:transition-shadow [&+span]:duration-(--dur-instant) [&[data-hot=true]+span]:ring-4 [&[data-hot=true]+span]:ring-primary/25';

const LINKED_ROW =
  '-mx-2 -my-1 block rounded-md px-2 py-1 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-[hot=true]:bg-primary-light/60';

/** The frame side of a link: wraps the marked element. */
export const Linked: React.FC<{ n: number; bind: Bind; children: React.ReactNode }> = ({
  n,
  bind,
  children,
}) => (
  <div {...bind(n)} className={LINKED_FRAME}>
    {children}
  </div>
);

/** The legend side of a link: wraps the sentence. */
export const Row: React.FC<{ n: number; bind: Bind; children: React.ReactNode }> = ({
  n,
  bind,
  children,
}) => (
  <span {...bind(n)} className={LINKED_ROW}>
    {children}
  </span>
);
