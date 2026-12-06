/**
 * @module sidepanel/components/users/comparison/ComparisonAttributeRow
 * @description One row of the comparison's Attributes tab: an attribute's name and annotations,
 * then the two users' values with an equality marker between.
 *
 * @remarks
 * - The strip is a grid quoted from {@link ComparisonDiffTab} (grid tracks, not `flex-1` boxes),
 *   and the middle cell borrows the button silhouette without being interactive.
 * - Values wrap and never truncate: two values differing only in their tails would otherwise
 *   render identically beside a `≠`.
 * - Given an {@link AttributeEditCell} for a side, that cell delegates to {@link ProfileEditCell},
 *   so an attribute locked in the Profile pane is locked identically here. A dirty side gets an
 *   `Edited` badge saying what saving would make true.
 * - The marker is not recomputed from a draft and the row is never re-sorted. `=`/`≠` states what
 *   Okta holds; re-verdicting live would claim an unsaved agreement and move the row from under
 *   the cursor.
 * - Attribute names, labels and values are untrusted tenant data and frequently PII: render them
 *   through React's escaping, and never log them.
 */
import React from 'react';
import { Badge } from '../../shared';
import ProfileEditCell from '../ProfileEditCell';
import type { AttributeDescriptor } from '../profileAttributes';
import type { AttributeParityRow, AttributeVerdict } from './attributeParity';
import type { AttributeEditCell } from '../../../hooks/useProfileEdit';

/** Props for {@link ComparisonAttributeRow}. */
export interface ComparisonAttributeRowProps {
  /** The attribute and both users' values for it, from `attributeParityRows`. */
  row: AttributeParityRow;
  /** Display name of the context user (baseline): the LEFT cell. */
  contextName: string;
  /** Display name of the compared user: the RIGHT cell. */
  comparedName: string;
  /** Render the Okta name in mono instead of the human label (`config.showApiNames`). */
  showApiNames: boolean;
  /**
   * Names of the rules that read this attribute and currently grant either user
   * access. Absent or empty renders no chip; `undefined` is the ordinary
   * "no rule reads this" answer.
   */
  readers?: readonly string[];
  /**
   * The context user's editing cell for this attribute, joined by `row.name`.
   * **Present only while that column is editing**: absent renders the left cell
   * read-only, which is every other case.
   */
  contextCell?: AttributeEditCell;
  /** The compared user's editing cell for this attribute. Same contract as `contextCell`. */
  comparedCell?: AttributeEditCell;
}

/** `1 rule` / `3 rules`: the chip never says "rules" for one. */
const ruleChipLabel = (count: number): string => (count === 1 ? '1 rule' : `${count} rules`);

/**
 * Per-verdict marker glyph and its accessible name. `bothEmpty` takes `=`: the
 * two users genuinely agree, and it is counted as a difference nowhere.
 */
function markerFor(
  verdict: AttributeVerdict,
  contextName: string,
  comparedName: string,
): { glyph: string; label: string; matched: boolean } {
  switch (verdict) {
    case 'same':
      return { glyph: '=', label: 'Both users have the same value', matched: true };
    case 'bothEmpty':
      return { glyph: '=', label: 'Neither user has a value', matched: true };
    case 'onlyContext':
      return { glyph: '≠', label: `Only ${contextName} has a value`, matched: false };
    case 'onlyCompared':
      return { glyph: '≠', label: `Only ${comparedName} has a value`, matched: false };
    default:
      return { glyph: '≠', label: 'The two users have different values', matched: false };
  }
}

/**
 * The descriptor {@link ProfileEditCell} renders one side from: a **display
 * projection**, not the authoritative one. `raw` is left unset: the descriptor
 * a patch is built from lives in `useProfileEdit`'s own index, and a
 * half-populated copy must never reach a write.
 */
const cellAttribute = (row: AttributeParityRow, value: string): AttributeDescriptor => ({
  key: row.key,
  name: row.name,
  label: row.label,
  kind: row.kind,
  value,
  raw: undefined,
  isEmpty: value === '',
});

/**
 * One side of a row: the user it belongs to, and their value: read-only, or the
 * control for it when that column is editing. `min-h-9` is quoted from
 * `ComparisonDiffTab` so attribute and group rows share one rhythm.
 */
const ValueCell: React.FC<{
  userName: string;
  row: AttributeParityRow;
  value: string;
  cell?: AttributeEditCell;
}> = ({ userName, row, value, cell }) => (
  <span
    className="flex min-h-9 min-w-0 flex-col justify-center gap-0.5 rounded-md border border-neutral-200 bg-neutral-50 px-2 py-1"
    // Only in read mode: a tooltip over a field the reader is typing into
    // repeats a value they can already see and covers the one they are entering.
    title={cell ? undefined : value === '' ? `${userName} has no value for this attribute` : value}
  >
    <span className="truncate text-xs text-neutral-500">{userName}</span>
    {cell ? (
      <ProfileEditCell
        attribute={cellAttribute(row, value)}
        editability={cell.editability}
        draft={cell.draft}
        // A cell only exists while this column is editing. Stated rather than
        // inferred from `onChange`, which a locked attribute does not carry.
        editing
        onChange={cell.onChange}
        invalid={cell.invalid}
      />
    ) : value === '' ? (
      <span className="text-xs text-neutral-400 italic">— not set</span>
    ) : (
      <span className="min-w-0 text-sm break-words text-pretty text-neutral-900">{value}</span>
    )}
  </span>
);

/** What saving the current drafts would make true: the `Edited` badge's tooltip. */
function hypothetical(contextValue: string, comparedValue: string): string {
  if (contextValue === comparedValue) {
    return contextValue === ''
      ? 'Saving would leave neither user with a value here.'
      : 'Saving would make the two values match.';
  }
  return 'The two values would still differ after saving.';
}

/**
 * The mark saying one side has an unsaved change. Names its user in the text as
 * well as the tooltip, since both columns can be dirty at once.
 */
const EditedBadge: React.FC<{ userName: string; wouldBe: string }> = ({ userName, wouldBe }) => (
  <Badge
    variant="warning"
    title={`${userName} has an unsaved change to this attribute. The marker still describes what Okta holds today. ${wouldBe}`}
  >
    Edited<span className="sr-only">: {userName}</span>
  </Badge>
);

/**
 * One attribute row of the Attributes tab. An `<li>`, not a `ListRow`: the tab
 * is a dense table-like surface where one bordered container holds
 * `divide-y` rows, so the row carries no card border of its own.
 */
const ComparisonAttributeRow: React.FC<ComparisonAttributeRowProps> = ({
  row,
  contextName,
  comparedName,
  showApiNames,
  readers,
  contextCell,
  comparedCell,
}) => {
  const marker = markerFor(row.verdict, contextName, comparedName);
  // What each side would hold if saved right now — the badge tooltip only, never
  // the marker.
  const wouldBe = hypothetical(
    contextCell?.draft ?? row.contextValue,
    comparedCell?.draft ?? row.comparedValue,
  );

  return (
    <li className="flex flex-col gap-1.5 px-(--sp-row-x) py-(--sp-row-y) hover:bg-neutral-50/70">
      <span className="flex min-w-0 flex-wrap items-center gap-(--sp-inline)">
        <span
          className={`min-w-0 truncate text-sm text-neutral-800 ${showApiNames ? 'font-mono' : ''}`}
          // The other name, so switching `showApiNames` never costs the reader the
          // one they know the attribute by.
          title={showApiNames ? row.label : row.name}
        >
          {showApiNames ? row.name : row.label}
        </span>
        {readers && readers.length > 0 && (
          <Badge variant="primary" title={`Read by: ${readers.join(', ')}`}>
            {ruleChipLabel(readers.length)}
          </Badge>
        )}
        {row.hiddenByConfig && (
          <Badge
            variant="neutral"
            title="Your display configuration hides this attribute. It is shown here because the two users differ on it."
          >
            Hidden
          </Badge>
        )}
        {contextCell?.dirty && <EditedBadge userName={contextName} wouldBe={wouldBe} />}
        {comparedCell?.dirty && <EditedBadge userName={comparedName} wouldBe={wouldBe} />}
      </span>

      {/* Real equal thirds: grid TRACKS, not `flex-1` boxes. `gap-2` stays raw
          rather than a spacing role, as in `ComparisonDiffTab`'s parity strip. */}
      <span className="grid grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] items-stretch gap-2">
        <ValueCell userName={contextName} row={row} value={row.contextValue} cell={contextCell} />
        {/* Not a button, not focusable: a status that borrows the silhouette. */}
        <span
          role="img"
          aria-label={marker.label}
          title={marker.label}
          className={`flex min-h-9 items-center justify-center rounded-md border font-mono text-sm font-bold ${
            marker.matched
              ? 'border-success-light bg-success-light text-success-text'
              : 'border-warning-light bg-warning-light text-warning-text'
          }`}
        >
          {marker.glyph}
        </span>
        <ValueCell
          userName={comparedName}
          row={row}
          value={row.comparedValue}
          cell={comparedCell}
        />
      </span>
    </li>
  );
};

export default ComparisonAttributeRow;
