/**
 * @module sidepanel/components/rules/RuleTargetPicker
 * @description The inline group picker under the rule card's edit-mode rows:
 * type a name, pick a group, and it is staged as **Added**.
 *
 * `SearchDropdown` renders its results in flow, so they push the card's footer
 * down rather than floating over it. One search per settled query (300ms
 * debounce). The searcher states the shortest query it answers through
 * {@link GroupSearch.minQuery}: a snapshot-backed one
 * (`useRuleGroupSearch`) matches from one character at zero requests, and Okta's
 * `q=` search, which short-circuits anything shorter, needs two. A searcher that
 * states nothing is taken to be the live one. Groups already on the rule or
 * already staged are left out of the results.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { SearchDropdown } from '../shared';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import type { TargetGroup } from '../../hooks/useRuleTargetEdit';

/** One search hit. */
export interface GroupHit {
  id: string;
  name: string;
  /** Okta's group type — `OKTA_GROUP`, `APP_GROUP`. */
  type?: string;
}

/**
 * A group-name searcher. The minimum rides on the function itself, so it reaches
 * every picker through the props and context that already carry the searcher.
 */
export interface GroupSearch {
  (query: string): Promise<GroupHit[]>;
  /**
   * The shortest trimmed query this searcher answers. Absent means Okta's live
   * `q=` search, which answers two characters and up.
   */
  readonly minQuery?: number;
}

/** Props for {@link RuleTargetPicker}. */
export interface RuleTargetPickerProps {
  /** Search the org's groups by name. Its `minQuery`, when set, is the picker's minimum. */
  searchGroups: GroupSearch;
  /** Ids already on the rule or staged, left out of the results. */
  takenIds: ReadonlySet<string>;
  /** Stage the picked group. */
  onPick: (group: TargetGroup) => void;
  /** The field's visible label. Defaults to "Add a group". */
  label?: string;
}

/** The shortest query Okta's live `q=` search answers; `searchGroups` short-circuits shorter. */
const LIVE_MIN_QUERY = 2;

/**
 * The group picker.
 *
 * @param props - See {@link RuleTargetPickerProps}.
 */
const RuleTargetPicker: React.FC<RuleTargetPickerProps> = ({
  searchGroups,
  takenIds,
  onPick,
  label = 'Add a group',
}) => {
  const [query, setQuery] = useState('');
  // The answer, tagged with the query it answers: hits for an older query are
  // never shown against a newer one, and "searching" is simply "no answer yet".
  const [answer, setAnswer] = useState<{ query: string; hits: GroupHit[] }>({
    query: '',
    hits: [],
  });
  const minQuery = searchGroups.minQuery ?? LIVE_MIN_QUERY;
  const settled = useDebouncedValue(query.trim(), 300);
  const asking = settled.length >= minQuery;

  useEffect(() => {
    if (!asking) return;
    // The last query typed wins: a slow answer to an earlier one is dropped.
    let current = true;
    void searchGroups(settled).then((hits) => {
      if (current) setAnswer({ query: settled, hits });
    });
    return () => {
      current = false;
    };
  }, [asking, settled, searchGroups]);

  const searching = asking && answer.query !== settled;
  const results = useMemo(
    () =>
      (asking && answer.query === settled ? answer.hits : []).filter(
        (hit) => !takenIds.has(hit.id),
      ),
    [asking, answer, settled, takenIds],
  );

  const clear = () => setQuery('');

  return (
    <SearchDropdown<GroupHit>
      label={label}
      ariaLabel={label}
      placeholder="Search groups by name…"
      query={query}
      onQueryChange={setQuery}
      isSearching={searching}
      results={results}
      showDropdown={query.trim().length >= minQuery}
      getKey={(hit) => hit.id}
      onSelect={(hit) => {
        onPick({ id: hit.id, name: hit.name });
        clear();
      }}
      onClear={clear}
      renderResult={(hit) => (
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-neutral-900">{hit.name}</div>
          {hit.type && <div className="text-xs text-neutral-600">{hit.type}</div>}
        </div>
      )}
    />
  );
};

export default RuleTargetPicker;
