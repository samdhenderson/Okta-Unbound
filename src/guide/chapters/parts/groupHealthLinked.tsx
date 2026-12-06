/**
 * @module guide/chapters/parts/groupHealthLinked
 * @description The shared pieces of the Insights scenes: the marker and legend
 * link (`Target`, `Linked`), the count line an opened card cascades in, and the
 * bold name for a verb or a value.
 * @see docs/guide.md
 */
import React from 'react';

/**
 * One distribution row as a line of text: the guide wires no Members tab to
 * jump to. Rows cascade in behind the card's disclosure, `index` beats apart,
 * and leave together with it; both keyed on the `.disclose` wrapper's
 * `data-open`, so the card's own state drives the reveal.
 */
export const CountLine: React.FC<{
  label: string;
  count: number;
  pct: number;
  swatch?: string;
  index: number;
}> = ({ label, count, pct, swatch, index }) => (
  <li
    className="flex items-center justify-between gap-(--sp-inline) px-1 py-1 text-xs transition-[opacity,translate] duration-(--dur-move) ease-entrance delay-[calc(var(--guide-cascade-step)*var(--guide-i))] [[data-open='false']_&]:translate-y-1 [[data-open='false']_&]:opacity-0 [[data-open='false']_&]:delay-0 [[data-open='false']_&]:duration-(--dur-quick) [[data-open='false']_&]:ease-exit"
    style={{ '--guide-i': index } as React.CSSProperties}
  >
    <span className="flex min-w-0 items-center gap-(--sp-inline)">
      {swatch ? (
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-xs"
          style={{ background: swatch }}
        />
      ) : null}
      <span className="min-w-0 truncate text-neutral-700">{label}</span>
    </span>
    <span className="shrink-0 tabular-nums text-neutral-500">
      {count.toLocaleString()} ({Math.round(pct)}%)
    </span>
  </li>
);

/**
 * The element a `Marker` wraps, tagged so `Linked` can find it. Sits directly
 * inside the marker, so the dot is its next sibling and a rule can reach it.
 * The ring colour is set here; `Linked` only switches the ring on.
 */
export const Target: React.FC<{ n: number; children: React.ReactNode }> = ({ n, children }) => (
  <div
    data-guide-target={n}
    className="rounded-md ring-primary-highlight transition-shadow duration-(--dur-instant) ease-standard"
  >
    {children}
  </div>
);

/**
 * Lights a marker and its legend row together. A row counts as hot when its
 * `Target` is hovered or holds keyboard focus (`:focus-visible`, so a mouse click
 * does not pin a row lit), or when the row itself is hovered; while
 * hot, the row tints, the target rings, and the dot gets a halo. Written once
 * per marker number because Tailwind reads class names, not templates; a scene
 * with fewer markers simply never matches the higher rules.
 *
 * Colour and shadow only, over `--dur-instant`: nothing here moves a thing a
 * reader is looking at, and the blanket reduced-motion freeze covers the rest.
 */
const LINKED =
  '[&_.guide-legend>li]:rounded-sm [&_.guide-legend>li]:transition-[background-color,box-shadow] [&_.guide-legend>li]:duration-(--dur-instant) [&_.guide-legend>li]:ease-standard ' +
  '[&_[data-guide-target]+span]:ring-primary-highlight [&_[data-guide-target]+span]:transition-shadow [&_[data-guide-target]+span]:duration-(--dur-instant) ' +
  "[&:has([data-guide-target='1']:hover,[data-guide-target='1']_:focus-visible,.guide-legend>li:nth-child(1):hover)_.guide-legend>li:nth-child(1)]:bg-primary-light " +
  "[&:has([data-guide-target='1']:hover,[data-guide-target='1']_:focus-visible,.guide-legend>li:nth-child(1):hover)_.guide-legend>li:nth-child(1)]:shadow-[0_0_0_6px_var(--color-primary-light)] " +
  "[&:has([data-guide-target='1']:hover,[data-guide-target='1']_:focus-visible,.guide-legend>li:nth-child(1):hover)_[data-guide-target='1']]:ring-2 " +
  "[&:has([data-guide-target='1']:hover,[data-guide-target='1']_:focus-visible,.guide-legend>li:nth-child(1):hover)_[data-guide-target='1']+span]:ring-4 " +
  "[&:has([data-guide-target='2']:hover,[data-guide-target='2']_:focus-visible,.guide-legend>li:nth-child(2):hover)_.guide-legend>li:nth-child(2)]:bg-primary-light " +
  "[&:has([data-guide-target='2']:hover,[data-guide-target='2']_:focus-visible,.guide-legend>li:nth-child(2):hover)_.guide-legend>li:nth-child(2)]:shadow-[0_0_0_6px_var(--color-primary-light)] " +
  "[&:has([data-guide-target='2']:hover,[data-guide-target='2']_:focus-visible,.guide-legend>li:nth-child(2):hover)_[data-guide-target='2']]:ring-2 " +
  "[&:has([data-guide-target='2']:hover,[data-guide-target='2']_:focus-visible,.guide-legend>li:nth-child(2):hover)_[data-guide-target='2']+span]:ring-4 " +
  "[&:has([data-guide-target='3']:hover,[data-guide-target='3']_:focus-visible,.guide-legend>li:nth-child(3):hover)_.guide-legend>li:nth-child(3)]:bg-primary-light " +
  "[&:has([data-guide-target='3']:hover,[data-guide-target='3']_:focus-visible,.guide-legend>li:nth-child(3):hover)_.guide-legend>li:nth-child(3)]:shadow-[0_0_0_6px_var(--color-primary-light)] " +
  "[&:has([data-guide-target='3']:hover,[data-guide-target='3']_:focus-visible,.guide-legend>li:nth-child(3):hover)_[data-guide-target='3']]:ring-2 " +
  "[&:has([data-guide-target='3']:hover,[data-guide-target='3']_:focus-visible,.guide-legend>li:nth-child(3):hover)_[data-guide-target='3']+span]:ring-4";

export const Linked: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className={LINKED}>{children}</div>
);

/** A verb or a value, named the way the panel names it. */
export const Name: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="font-medium text-neutral-900">{children}</span>
);
