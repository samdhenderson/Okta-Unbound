/**
 * @module sidepanel/components/shared/actionBar/MeasureProbe
 * @description The hidden probe an `ActionBar` row is measured through.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import Button, { type ButtonSize } from '../Button';
import Action from '../ActionBarAction';
import type { ActionDescriptor } from '../actionBarTypes';

/**
 * One row's hidden measurement probe. Never measure inside the real row:
 * `Button` is `flex: 0 1 auto`, so a width-constrained wrapping row reports the
 * shrunk width, not the natural one. Absolutely positioned so it adds no layout,
 * `max-content` + `nowrap` so nothing shrinks, and `aria-hidden`+`inert` so the
 * stylesheet-free jsdom run does not find every action three times.
 *
 * `cluster` is rendered only for the row that owns the **More** control; the
 * register overflows into the action row's tier and is charged no trailing box.
 */
export const MeasureProbe: React.FC<{
  actions: readonly ActionDescriptor[];
  cluster: boolean;
  probeRef: React.RefObject<HTMLDivElement | null>;
  /** Must match the size the measured row renders at, or the fit arithmetic
      reads widths from a different button. */
  size?: ButtonSize;
}> = ({ actions, cluster, probeRef, size }) => (
  <div
    ref={probeRef}
    aria-hidden="true"
    inert
    className="pointer-events-none invisible absolute top-0 left-0 flex w-max items-center gap-2 whitespace-nowrap"
  >
    {actions.map((action) => (
      <Action key={`f-${action.id}`} action={action} measure="full" {...(size ? { size } : {})} />
    ))}
    {actions.map((action) => (
      <Action
        key={`c-${action.id}`}
        action={action}
        compact
        measure="compact"
        {...(size ? { size } : {})}
      />
    ))}
    {cluster && (
      <span className="inline-flex items-center" data-measure="cluster">
        <span aria-hidden="true" className="mx-1 w-px self-stretch bg-neutral-200" />
        <Button variant="ghost" size="sm" icon="chevron-down" iconPosition="right">
          More
        </Button>
      </span>
    )}
  </div>
);
