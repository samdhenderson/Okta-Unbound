/**
 * @module sidepanel/components/groups/detail/AttributeSpreadBar
 * @description One attribute's value composition as a single segmented bar.
 *
 * The bar describes populated members only — a blank is the absence of a value,
 * not a value people share, so the blank count gets its own line in the card's
 * expanded body instead of a segment. The aggregated `Other` row is drawn with
 * {@link CHART_TAIL_HATCH} rather than a flat neutral, so "this is the rest, not a
 * thing" survives greyscale.
 *
 * `aria-hidden`, because the bar states proportions and no labels: it is
 * decoration over content the card states in text — the value count and fill rate
 * beside it, the itemised list one disclosure away. That rule lives on the shared
 * {@link SpreadBar} this draws through; what is specific here is which paint a
 * value takes and the exclusion of blanks.
 */
import React from 'react';
import { SpreadBar } from '../../shared';
import { spreadSegments } from './attributeSpread';
import type { BreakdownRow } from '../../members/memberAnalytics';

/** Props for {@link AttributeSpreadBar}. */
export interface AttributeSpreadBarProps {
  /** One attribute's distribution rows (blanks and the tail included; both are handled). */
  rows: readonly BreakdownRow[];
  /** Layout classes only — never colour. */
  className?: string;
}

/**
 * A segmented proportion bar for one attribute's populated value spread, with the
 * folded-away tail hatched rather than tinted.
 *
 * @param props - See {@link AttributeSpreadBarProps}.
 */
const AttributeSpreadBar: React.FC<AttributeSpreadBarProps> = ({ rows, className = '' }) => (
  <SpreadBar
    className={className}
    segments={spreadSegments(rows).map(({ row, background, isTail }) => ({
      key: row.value,
      background,
      count: row.count,
      title: isTail
        ? `${row.label} — ${row.count.toLocaleString()} members`
        : `${row.label} — ${row.count.toLocaleString()} (${Math.round(row.pct)}%)`,
    }))}
  />
);

export default AttributeSpreadBar;
