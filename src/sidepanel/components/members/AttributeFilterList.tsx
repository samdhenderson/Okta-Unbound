/**
 * @module sidepanel/components/members/AttributeFilterList
 * @description The discovered profile attributes, as a list of ways in — not as a report.
 *
 * In the filter drawer an attribute is a *route to a value*, so each needs one
 * row carrying its name, its distinct-value count, and whether it is currently
 * filtering — not a card with a spread bar and a legend. The distributions
 * themselves are analysis and live on the Insights tab.
 *
 * Activating a row opens `BreakdownDetailsModal`, the same value picker Insights
 * uses, rather than a second one here: the sentinel handling and active-value
 * highlighting have exactly one home.
 */
import React from 'react';
import { ListRow } from '../shared';
import Icon from '../shared/Icon';
import type { AttributeSummary } from './memberAnalytics';
import { pluralNoun } from '../../../shared/utils/plural';

/** Props for {@link AttributeFilterList}. */
export interface AttributeFilterListProps {
  /** Discovered profile attributes, in `discoverAttributeBreakdowns` order. */
  attributes: AttributeSummary[];
  /**
   * Attribute keys with at least one active filter. Drives the row's `selected`
   * state, so a reader can see which attribute a chip above came from without
   * opening anything.
   */
  filteredKeys: ReadonlySet<string>;
  /** Open the value picker for one attribute key. */
  onSelect: (attributeKey: string) => void;
}

/** One row per discovered profile attribute; each opens the value picker. */
const AttributeFilterList: React.FC<AttributeFilterListProps> = ({
  attributes,
  filteredKeys,
  onSelect,
}) => {
  if (attributes.length === 0) {
    return (
      <p className="text-xs text-neutral-500">
        No profile attribute (department, title, location…) is populated for this group, so there is
        nothing to filter by.
      </p>
    );
  }

  return (
    <ul className="space-y-(--sp-inline)">
      {attributes.map((attribute) => {
        const active = filteredKeys.has(attribute.key);
        return (
          <li key={attribute.key}>
            <ListRow
              as="button"
              density="compact"
              state={active ? 'selected' : 'default'}
              onClick={() => onSelect(attribute.key)}
              /* The visible text is the attribute name alone, which does not
                 say what activating the row does. The accessible name states it. */
              ariaLabel={`${attribute.label}: choose a value to filter by`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-semibold text-neutral-900">
                  {attribute.label}
                </span>
                <span className="flex flex-shrink-0 items-center gap-1.5">
                  <span className="text-xs tabular-nums text-neutral-600">
                    {attribute.distinct.toLocaleString()} {pluralNoun(attribute.distinct, 'value')}
                  </span>
                  <Icon type="chevron-right" size="xs" className="text-neutral-400" />
                </span>
              </span>
            </ListRow>
          </li>
        );
      })}
    </ul>
  );
};

export default AttributeFilterList;
