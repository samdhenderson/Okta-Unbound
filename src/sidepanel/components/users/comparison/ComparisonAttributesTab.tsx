/**
 * @module sidepanel/components/users/comparison/ComparisonAttributesTab
 * @description What is different about the two users, attribute by attribute, in the admin's own
 * categories and order.
 *
 * @remarks
 * - Borrows `ComparisonDiffTab`'s chrome (filter pills, a search field, one bordered container of
 *   `divide-y` `<li>` rows) and departs from it in two places: cells carry values, not
 *   checkmarks, and rows group under category eyebrows in the admin's configured order, as the
 *   Profile pane groups them. {@link ComparisonAttributeRow} holds the row itself.
 * - Hidden differences are disclosed, never dropped: `hiddenDifferences` is stated above the list
 *   with a control that reveals those rows inline, each marked `Hidden`. A hidden row carrying a
 *   draft is listed whether or not the disclosure is open, so collapsing it cannot take an edit
 *   off screen while leaving it in the patch.
 * - Either user's profile is editable from here: controls in {@link ComparisonAttributesToolbar},
 *   cells from `useProfileEdit`, joined to a row by bare attribute `name`. The verdicts, ordering
 *   and pill counts describe what Okta holds, never the form.
 * - Attribute names, labels and values are untrusted tenant data and frequently PII: render them
 *   through React's escaping, and never log them.
 */
import React, { useMemo, useState } from 'react';
import { EmptyState, Eyebrow } from '../../shared';
import ComparisonAttributeRow from './ComparisonAttributeRow';
import ComparisonAttributesToolbar, { type AttributeFilter } from './ComparisonAttributesToolbar';
import { UNCATEGORIZED, UNCATEGORIZED_LABEL } from '../profileAttributeBlocks';
import type { AttributeParityRow, AttributeVerdict } from './attributeParity';
import type { ProfileRuleReads } from '../profileRuleReads';
import type { ComparisonEditSide } from '../../../hooks/useComparisonProfileEdit';
import type { ProfileDisplayConfig } from '../../../../shared/storage/profileDisplayStore';

/** Props for {@link ComparisonAttributesTab}. */
export interface ComparisonAttributesTabProps {
  /** Display name of the context user (baseline): the LEFT cell of every row. */
  contextName: string;
  /** Display name of the compared user: the RIGHT cell of every row. */
  comparedName: string;
  /**
   * The config-visible rows from `attributeParityRows`, already ordered
   * differences-first, then the config's order, then A–Z. **Never re-sorted here.**
   */
  rows: readonly AttributeParityRow[];
  /** Rows the config hides, kept whole so this surface can reveal them on demand. */
  hiddenRows: readonly AttributeParityRow[];
  /** How many of `hiddenRows` actually differ: the number behind the disclosure line. */
  hiddenDifferences: number;
  /**
   * The admin's reconciled display configuration. Read for the category list and
   * its order, `showApiNames` and `showRuleChips`: this component decides
   * nothing about placement itself.
   */
  config: ProfileDisplayConfig;
  /**
   * Attribute Okta name to the names of the rules that read it and currently
   * grant either user access, from `profileRuleReads`. Attributes absent from the
   * map carry no chip.
   *
   * `undefined` is the whole map absent (the org rule inventory or one of the two
   * users' group lists was never read) and carries no chip anywhere, because the
   * pair's answer does not exist.
   */
  ruleReads: ProfileRuleReads | undefined;
  /**
   * The context user's editor, from `useComparisonProfileEdit`. Absent leaves the
   * left column read-only.
   */
  contextEdit?: ComparisonEditSide;
  /** The compared user's editor. Same contract as `contextEdit`. */
  comparedEdit?: ComparisonEditSide;
}

/** One rendered category: its label and the rows that landed in it, in list order. */
interface AttributeBlock {
  key: string;
  name: string;
  rows: AttributeParityRow[];
}

/** Whether a verdict is something an admin might act on. Matches `attributeParity`'s own rule. */
const isDifference = (verdict: AttributeVerdict): boolean =>
  verdict === 'differs' || verdict === 'onlyContext' || verdict === 'onlyCompared';

/**
 * Group rows into the admin's categories, in the admin's order, Uncategorized
 * last. Empty blocks are dropped: an empty heading would read as a finding.
 */
function buildBlocks(
  rows: readonly AttributeParityRow[],
  categories: ProfileDisplayConfig['categories'],
): AttributeBlock[] {
  const byKey = new Map<string, AttributeParityRow[]>();
  for (const row of rows) {
    const bucket = byKey.get(row.categoryKey);
    if (bucket) bucket.push(row);
    else byKey.set(row.categoryKey, [row]);
  }

  const blocks: AttributeBlock[] = [];
  for (const category of categories) {
    const held = byKey.get(category.key);
    if (held && held.length > 0) blocks.push({ ...category, rows: held });
  }
  const uncategorized = byKey.get(UNCATEGORIZED);
  if (uncategorized && uncategorized.length > 0) {
    blocks.push({ key: UNCATEGORIZED, name: UNCATEGORIZED_LABEL, rows: uncategorized });
  }
  return blocks;
}

/** The attribute diff: two values per row, an equality marker, and the config's grouping. */
const ComparisonAttributesTab: React.FC<ComparisonAttributesTabProps> = ({
  contextName,
  comparedName,
  rows,
  hiddenRows,
  hiddenDifferences,
  config,
  ruleReads,
  contextEdit,
  comparedEdit,
}) => {
  const [filter, setFilter] = useState<AttributeFilter>('differences');
  const [query, setQuery] = useState('');
  const [revealHidden, setRevealHidden] = useState(false);

  const contextCells = contextEdit?.cells;
  const comparedCells = comparedEdit?.cells;

  // Attribute names carrying an unsaved draft on either side. Both maps are
  // empty unless their column is editing, so this is an empty set in every
  // read-only render.
  const dirtyNames = useMemo(() => {
    const names = new Set<string>();
    for (const cells of [contextCells, comparedCells]) {
      if (cells === undefined) continue;
      for (const cell of Object.values(cells)) if (cell.dirty) names.add(cell.name);
    }
    return names;
  }, [contextCells, comparedCells]);

  // Revealed rows join the list in their own categories, never a separate block:
  // an attribute's category is a fact about the attribute, not about whether it
  // is hidden. A hidden row holding a draft is listed either way.
  const listed = useMemo(
    () =>
      revealHidden
        ? [...rows, ...hiddenRows]
        : [...rows, ...hiddenRows.filter((row) => dirtyNames.has(row.name))],
    [rows, hiddenRows, revealHidden, dirtyNames],
  );

  const differenceCount = listed.filter((row) => isDifference(row.verdict)).length;
  const sharedCount = listed.length - differenceCount;

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return listed.filter((row) => {
      if (filter === 'differences' && !isDifference(row.verdict)) return false;
      if (filter === 'shared' && isDifference(row.verdict)) return false;
      if (needle === '') return true;
      return (
        row.label.toLowerCase().includes(needle) ||
        row.name.toLowerCase().includes(needle) ||
        row.contextValue.toLowerCase().includes(needle) ||
        row.comparedValue.toLowerCase().includes(needle)
      );
    });
  }, [listed, filter, query]);

  const blocks = useMemo(
    () => buildBlocks(visible, config.categories),
    [visible, config.categories],
  );

  return (
    // Viewport-derived rather than `h-full`, for the reason `ComparisonDiffTab`
    // documents: there is no definite-height chain to inherit in the side panel.
    <div className="flex min-h-[calc(100vh-22rem)] flex-1 flex-col gap-2">
      <ComparisonAttributesToolbar
        filter={filter}
        onFilterChange={setFilter}
        differenceCount={differenceCount}
        sharedCount={sharedCount}
        totalCount={listed.length}
        query={query}
        onQueryChange={setQuery}
        hiddenDifferences={hiddenDifferences}
        revealHidden={revealHidden}
        onToggleHidden={() => setRevealHidden((shown) => !shown)}
        contextEdit={contextEdit}
        comparedEdit={comparedEdit}
      />

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-neutral-200 bg-white">
        {blocks.length === 0 ? (
          <EmptyState
            icon="list"
            title={listed.length === 0 ? 'No attributes to compare' : 'No attributes match'}
            description={
              listed.length === 0
                ? 'Neither user has any profile attributes this org defines.'
                : 'No attribute matches this filter. Try another term, or switch to All.'
            }
          />
        ) : (
          <div className="scrollable-list min-h-0 flex-1 divide-y divide-neutral-100 overflow-y-auto">
            {blocks.map((block) => (
              <section key={block.key}>
                <Eyebrow as="div" className="px-(--sp-row-x) pt-3 pb-1">
                  {block.name}
                </Eyebrow>
                <ul aria-label={block.name} className="divide-y divide-neutral-100">
                  {block.rows.map((row) => (
                    <ComparisonAttributeRow
                      key={row.key}
                      row={row}
                      contextName={contextName}
                      comparedName={comparedName}
                      showApiNames={config.showApiNames}
                      readers={config.showRuleChips ? ruleReads?.[row.name] : undefined}
                      // Joined by the bare attribute name, the key the parity
                      // row, the config, the rule reads and both editors share.
                      // Undefined whenever that column is not editing.
                      contextCell={contextCells?.[row.name]}
                      comparedCell={comparedCells?.[row.name]}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ComparisonAttributesTab;
