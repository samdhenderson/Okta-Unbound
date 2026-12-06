/**
 * @module guide/chapters/apps/rowLinks
 * @description The marker-to-legend link: a lit number, the target and sentence that paint from it, and the row list that lights rows by position.
 * @see docs/guide.md
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { Marker } from '../../shell/Callout';
import { ROW_GAP, type Lit } from './lit';

/**
 * A marker's target. Wraps the card a `Marker` points at, lights when its
 * number is lit, and reports hover and focus so the legend row can light too.
 */
export const Target: React.FC<{ n: number; link: Lit; children: React.ReactNode }> = ({
  n,
  link,
  children,
}) => {
  const on = link.lit === n;
  return (
    <div
      data-lit={on || undefined}
      className={`rounded-md transition-shadow duration-(--dur-instant) ${on ? 'ring-2 ring-primary-highlight' : ''}`}
      {...link.bind(n)}
    >
      {children}
    </div>
  );
};

/**
 * The lit row's ring, painted from the list: the row that is a list item takes
 * no wrapper, so the list carries the lit number and a rule per position
 * paints the ring. Written once per marker number because Tailwind reads
 * class names, not templates; a scene with fewer rows never matches the higher
 * rules. The transition names the row's own hover colours too, so the ring
 * does not take them over.
 */
const LIT_ROW =
  '[&>li]:ring-primary-highlight [&>li]:transition-[background-color,border-color,box-shadow] [&>li]:duration-(--dur-instant) [&>li]:ease-standard ' +
  "[&[data-lit='1']>li:nth-child(1)]:ring-2 [&[data-lit='2']>li:nth-child(2)]:ring-2 " +
  "[&[data-lit='3']>li:nth-child(3)]:ring-2 [&[data-lit='4']>li:nth-child(4)]:ring-2";

/** The 1-based position of the row an event landed in, or null outside every row. */
const rowOf = (list: HTMLElement, target: unknown): number | null => {
  const row = target instanceof Element ? target.closest('li') : null;
  if (!row || row.parentElement !== list) return null;
  return Array.prototype.indexOf.call(list.children, row) + 1;
};

/**
 * One list of rows that are `<li>`s, each with a marker beside it. The rows
 * sit directly in the `<ul>`, so a screen reader hears one list of n items,
 * the way the panel's Access and Apps panes read. A row cannot carry a
 * wrapper, so the list does the wrapper's two jobs: it reads hover and focus
 * off the row the event landed in, and it paints the lit row's ring by
 * position. The markers sit in a gutter overlay that mirrors the rows'
 * measured heights, so each dot lands where a `Marker` around the row would
 * put it, and follows the row as a disclosure opens.
 */
export const RowList: React.FC<{
  link: Lit;
  gap: keyof typeof ROW_GAP;
  children: React.ReactNode;
}> = ({ link, gap, children }) => {
  const ref = useRef<HTMLElement | null>(null);
  const [heights, setHeights] = useState<number[]>([]);

  // Under jsdom there is no observer and nothing to measure; the rows still list.
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list || typeof window.ResizeObserver !== 'function') return;
    const rows = Array.from(list.children) as HTMLElement[];
    const measure = () => setHeights(rows.map((row) => row.offsetHeight));
    const observer = new window.ResizeObserver(measure);
    rows.forEach((row) => observer.observe(row));
    measure();
    return () => observer.disconnect();
  }, []);

  // Focus moving between two controls inside the list is not a leave.
  const leave = (event: React.FocusEvent<HTMLElement>) => {
    const next: unknown = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    link.set(null);
  };

  return (
    <div className="relative">
      <ul
        ref={(node) => {
          ref.current = node;
        }}
        data-lit={link.lit ?? undefined}
        className={`flex flex-col ${ROW_GAP[gap]} ${LIT_ROW}`}
        onPointerOver={(event) => link.set(rowOf(event.currentTarget, event.target))}
        onPointerLeave={() => link.set(null)}
        onFocus={(event) => link.set(rowOf(event.currentTarget, event.target))}
        onBlur={leave}
      >
        {children}
      </ul>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 flex flex-col ${ROW_GAP[gap]}`}
      >
        {heights.map((height, index) => (
          <Marker key={index} n={index + 1} align="top">
            <div style={{ height }} />
          </Marker>
        ))}
      </div>
    </div>
  );
};

/** A legend sentence that lights with its target, and lights it back on hover. */
export const Sentence: React.FC<{ n: number; link: Lit; children: React.ReactNode }> = ({
  n,
  link,
  children,
}) => {
  const on = link.lit === n;
  return (
    <span
      data-lit={on || undefined}
      className={`-mx-1.5 -my-0.5 block rounded-md px-1.5 py-0.5 transition-colors duration-(--dur-instant) ${on ? 'bg-primary-light' : ''}`}
      {...link.bind(n)}
    >
      {children}
    </span>
  );
};
