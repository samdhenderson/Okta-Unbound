/**
 * @module guide/show/Assemble
 * @description Pieces landing one at a time inside a stage.
 *
 * @remarks
 * - Wraps a part of a beat and gives each matched element an index in `--guide-i`.
 *   `guide.css` turns that into a cascade once `data-live` is set.
 * - The default selector is the wrapper's direct children, which covers a list of rows. A
 *   component that renders its pieces deeper (the rail's tabs sit inside a tablist) passes
 *   a selector, since CSS cannot index descendants.
 * - Nothing is held invisible before `live`: the wrapper is mounted by the beat that needs
 *   it, so `live` is usually just `true`. The prop exists so a beat can mount the pieces
 *   early and pour them in later.
 *
 * @see docs/guide.md
 */
import React, { useLayoutEffect, useRef } from 'react';

export interface AssembleProps {
  /** Which elements cascade. Defaults to the wrapper's direct children. */
  selector?: string;
  /** Start the cascade. Defaults to true. */
  live?: boolean;
  /** Rendered as the wrapper. Defaults to `div`. */
  as?: 'div' | 'ul' | 'ol';
  className?: string;
  children: React.ReactNode;
}

const Assemble: React.FC<AssembleProps> = ({
  selector = ':scope > *',
  live = true,
  as: Tag = 'div',
  className,
  children,
}) => {
  const ref = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>(selector).forEach((el, index) => {
      el.style.setProperty('--guide-i', String(index));
      el.setAttribute('data-guide-piece', '');
    });
  }, [selector, children]);

  return (
    <Tag
      ref={ref as React.RefObject<HTMLDivElement & HTMLUListElement & HTMLOListElement>}
      className={`guide-assemble${className ? ` ${className}` : ''}`}
      data-live={live || undefined}
    >
      {children}
    </Tag>
  );
};

export default Assemble;
