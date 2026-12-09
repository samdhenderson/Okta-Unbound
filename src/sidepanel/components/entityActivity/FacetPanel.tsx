/**
 * @module sidepanel/components/entityActivity/FacetPanel
 * @description The Filters panel: one collapsible group per facet, each listing the values the
 * events read carry. Pressing a value includes it; its minus button excludes it.
 *
 * @remarks
 * - A value shows a count and a proportion bar only when the facet value carries a count, which
 *   it does once the window is fully read. Before that it shows the name alone: a page is not a
 *   total, and an unread count is absent, never 0.
 * - Exclude is its own button, so the keyboard reaches it; nothing depends on Alt-click.
 * - Kind wears `refresh`: choosing one kind reads again.
 * - A long list is capped; chosen values always show.
 *
 * @see docs/activity.md
 */
import React, { useState } from 'react';
import { Button, Checkbox, DisclosureRow, IconButton, ProportionRow } from '../shared';
import Icon from '../shared/Icon';
import type { ActivityFilters, FacetKey } from '../../activity/activityFilterModel';
import type { Facet, FacetValue } from '../../activity/activityFacets';
import { FACET_WORD, facetSetOf, staticLabelOf, valueText } from './activityFilterEdits';

/** Values listed before *Show N more*. */
export const FACET_VALUES_SHOWN = 6;

/** Props for {@link FacetPanel}. */
export interface FacetPanelProps {
  /** DOM id of the panel, for the toggle's `aria-controls`. */
  id: string;
  facets: readonly Facet[];
  filters: ActivityFilters;
  onToggle: (key: FacetKey, value: string, side: 'include' | 'exclude') => void;
}

const OPEN_AT_FIRST: ReadonlySet<FacetKey> = new Set<FacetKey>(['outcome', 'actor']);

interface ValueRowProps {
  facetKey: FacetKey;
  value: FacetValue;
  state: 'include' | 'exclude' | null;
  max: number;
  onToggle: FacetPanelProps['onToggle'];
}

const ValueRow: React.FC<ValueRowProps> = ({ facetKey, value, state, max, onToggle }) => {
  const printed = valueText(facetKey, value.value, (k, v) => staticLabelOf(k, v) ?? value.label);
  const name = (
    <span
      title={value.value}
      className={`min-w-0 truncate text-xs text-neutral-800 ${printed.mono ? 'font-mono' : ''} ${
        state === 'exclude' ? 'line-through' : ''
      }`}
    >
      {printed.text}
    </span>
  );
  return (
    <li className="flex items-center gap-1">
      <div className="min-w-0 flex-1">
        {value.count === null ? (
          <Checkbox
            checked={state === 'include'}
            onChange={() => onToggle(facetKey, value.value, 'include')}
            label={name}
            className="min-w-0 px-2.5 py-1.5"
          />
        ) : (
          <ProportionRow
            pct={max > 0 ? (value.count / max) * 100 : 0}
            pressed={state === 'include'}
            ariaLabel={`${printed.text} ${value.count.toLocaleString()}`}
            active={state === 'include'}
            onClick={() => onToggle(facetKey, value.value, 'include')}
          >
            {name}
            <span className="shrink-0 text-xs font-medium tabular-nums text-neutral-700">
              {value.count.toLocaleString()}
            </span>
          </ProportionRow>
        )}
      </div>
      <IconButton
        label={`Exclude ${printed.text}`}
        variant="subtle"
        size="sm"
        active={state === 'exclude'}
        className={state === 'exclude' ? 'bg-neutral-200 text-neutral-900' : ''}
        onClick={() => onToggle(facetKey, value.value, 'exclude')}
      >
        <Icon type="minus" size="xs" />
      </IconButton>
    </li>
  );
};

/** The panel. */
const FacetPanel: React.FC<FacetPanelProps> = ({ id, facets, filters, onToggle }) => {
  const [open, setOpen] = useState<ReadonlySet<FacetKey>>(OPEN_AT_FIRST);
  const [all, setAll] = useState<ReadonlySet<FacetKey>>(new Set());
  const flip = (set: ReadonlySet<FacetKey>, key: FacetKey): Set<FacetKey> => {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    return next;
  };

  return (
    <div
      id={id}
      className="space-y-1 border-b border-neutral-200 bg-neutral-50 px-(--sp-row-x) py-(--sp-inline) empty:hidden"
    >
      {facets
        .filter((facet) => facet.values.length > 0)
        .map((facet) => {
          const key = facet.key;
          const set = facetSetOf(filters, key);
          const chosen = set.include.length + set.exclude.length;
          const isOpen = open.has(key);
          const listId = `${id}-${key}`;
          const max = Math.max(0, ...facet.values.map((v) => v.count ?? 0));
          const stateOf = (v: string) =>
            set.include.includes(v) ? 'include' : set.exclude.includes(v) ? 'exclude' : null;
          const showAll = all.has(key);
          const shown = showAll
            ? facet.values
            : facet.values.filter((v, i) => i < FACET_VALUES_SHOWN || stateOf(v.value) !== null);
          const hidden = facet.values.length - shown.length;
          return (
            <div key={key}>
              <DisclosureRow
                size="sm"
                align="center"
                open={isOpen}
                onToggle={() => setOpen(flip(open, key))}
                controls={listId}
                className="px-1 py-1"
              >
                <span className="font-semibold text-neutral-900">{FACET_WORD[key]}</span>
                {key === 'kind' && (
                  <span title="≤ 3 requests" className="text-neutral-500">
                    <Icon type="refresh" size="xs" />
                  </span>
                )}
                {chosen > 0 && (
                  <span className="ml-auto pr-1 tabular-nums text-neutral-700">{chosen}</span>
                )}
              </DisclosureRow>
              {isOpen && (
                <>
                  <ul id={listId} aria-label={FACET_WORD[key]} className="space-y-0.5 pl-4">
                    {shown.map((v) => (
                      <ValueRow
                        key={v.value}
                        facetKey={key}
                        value={v}
                        state={stateOf(v.value)}
                        max={max}
                        onToggle={onToggle}
                      />
                    ))}
                  </ul>
                  {(hidden > 0 || showAll) && facet.values.length > FACET_VALUES_SHOWN && (
                    <div className="pl-4">
                      <Button variant="link" size="xs" onClick={() => setAll(flip(all, key))}>
                        {showAll ? 'Show fewer' : `Show ${hidden} more`}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
    </div>
  );
};

export default FacetPanel;
