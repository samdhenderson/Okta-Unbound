/**
 * @module sidepanel/components/members/AttributeFacet
 * @description Compact card visualizing one profile attribute's value distribution as clickable
 * filters.
 *
 * @remarks
 * - It shows a segmented "spread bar" plus a short legend of the leading values. Every segment
 *   and legend entry toggles a member-list filter, and "View all" opens the full distribution.
 * - Named values use an indigo ramp. "(none)" and "Other" use neutrals.
 */
import React from 'react';
import type { AttributeSummary, BreakdownRow } from './memberAnalytics';
import { NONE_VALUE, OTHER_VALUE } from './memberAnalytics';
import { INDIGO_RAMP, CHART_NONE_COLOR, CHART_OTHER_COLOR } from '../../theme/chartPalette';
import { LegendItem, SpreadBar, TextLink } from '../shared';

/** Props for {@link AttributeFacet}. */
interface AttributeFacetProps {
  /** The attribute and its precomputed value distribution. */
  summary: AttributeSummary;
  /** Canonical values currently active as filters for this attribute. */
  activeValues: Set<string>;
  /** Toggle a value as a member-list filter. */
  onToggleValue: (row: BreakdownRow) => void;
  /** Open the full value distribution for this attribute. */
  onExpand: () => void;
}

/** Assign a segment color to a row given its position among the named values. */
function rowColor(row: BreakdownRow, namedIndex: number): string {
  if (row.value === NONE_VALUE) return CHART_NONE_COLOR;
  if (row.value === OTHER_VALUE) return CHART_OTHER_COLOR;
  return INDIGO_RAMP[Math.min(namedIndex, INDIGO_RAMP.length - 1)];
}

/**
 * A compact card summarizing one profile attribute's value distribution: a single
 * segmented "spread bar" plus a short legend of the leading values. Every part is a
 * quick filter; "View all" opens the complete distribution.
 */
const AttributeFacet: React.FC<AttributeFacetProps> = ({
  summary,
  activeValues,
  onToggleValue,
  onExpand,
}) => {
  const { label, distinct, fillRate, rows } = summary;
  const hasActive = activeValues.size > 0;

  // Precompute a stable color per row. Named values consume the indigo ramp in
  // order; "(none)" / "Other" always take a neutral tone.
  const isNamedRow = (row: BreakdownRow) => row.value !== NONE_VALUE && row.value !== OTHER_VALUE;
  const colored = rows.map((row, i) => {
    const isNamed = isNamedRow(row);
    const namedIndex = rows.slice(0, i).filter(isNamedRow).length;
    return { row, color: rowColor(row, isNamed ? namedIndex : 0), isNamed };
  });

  // Legend: the three leading rows, plus a "+N more" affordance for the rest.
  const legend = colored.slice(0, 3);
  const shownDistinct = legend.filter((c) => c.isNamed).length;
  const moreCount = distinct - shownDistinct;

  return (
    <div
      className={`group rounded-lg border bg-white p-(--sp-card) transition-colors duration-(--dur-instant) ${
        hasActive
          ? 'border-primary-highlight ring-1 ring-primary-highlight'
          : 'border-neutral-200 hover:border-neutral-300'
      }`}
    >
      {/* Header: attribute name + count, which doubles as the "view all" control */}
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {hasActive && (
            <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-primary" aria-hidden />
          )}
          <span className="truncate text-xs font-semibold text-neutral-900" title={label}>
            {label}
          </span>
        </div>
        <TextLink
          tone="muted"
          size="sm"
          onClick={onExpand}
          title={`Browse all ${distinct.toLocaleString()} values`}
          className="flex-shrink-0 tabular-nums"
        >
          {/* One child, so the link's flex box cannot swallow the space before the fill rate. */}
          <span>
            {distinct.toLocaleString()} {distinct === 1 ? 'value' : 'values'}
            {fillRate < 99.5 && (
              <span className="text-neutral-400"> · {Math.round(fillRate)}% set</span>
            )}
          </span>
        </TextLink>
      </div>

      {/* Segmented spread bar: the whole distribution at a glance */}
      <SpreadBar
        className="mt-2"
        segments={colored.map(({ row, color }) => {
          const clickable = row.value !== OTHER_VALUE;
          return {
            key: row.value,
            title: `${row.label} — ${row.count.toLocaleString()} (${row.pct.toFixed(0)}%)`,
            count: row.count,
            background: color,
            label: `${label}: ${row.label}, ${row.count.toLocaleString()} members`,
            onSelect: clickable ? () => onToggleValue(row) : onExpand,
            dimmed: hasActive && !activeValues.has(row.value),
            disabled: !clickable,
          };
        })}
      />

      {/* Legend: leading values as quick filters */}
      <div className="mt-2 flex flex-wrap items-center gap-x-(--sp-inline) gap-y-1">
        {legend.map(({ row, color, isNamed }) => (
          <LegendItem
            key={row.value}
            label={row.label}
            swatch={color}
            trailing={`${row.pct.toFixed(0)}%`}
            pressed={activeValues.has(row.value)}
            onToggle={() => onToggleValue(row)}
            disabled={row.value === OTHER_VALUE}
            tone={isNamed ? 'default' : 'muted'}
          />
        ))}
        {moreCount > 0 && (
          <TextLink size="sm" onClick={onExpand}>
            +{moreCount.toLocaleString()} more
          </TextLink>
        )}
      </div>
    </div>
  );
};

export default AttributeFacet;
