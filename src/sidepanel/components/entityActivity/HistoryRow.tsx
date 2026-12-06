/**
 * @module sidepanel/components/entityActivity/HistoryRow
 * @description One row of an Activity history list: a person, group, app or
 * rule the events named. The name opens it; one line says what the events read
 * show about it; on a list read around a moment, two narrow columns mark it
 * then and today; and where the list can tick, Select mode ticks it into the
 * panel-wide selection.
 *
 * @remarks
 * - The columns are glyphs for the eye (`●` held, `○` not, `●→○` / `○→●` changed by the
 *   selected moment), keyed once above the list, and hidden from a screen reader, which hears
 *   the row's sentence instead.
 * - A change made here leads the line as a `Badge` word, never as a row tone: a tone on a row
 *   means a staged change about to be written.
 * - The primary line follows the row contract (`text-sm font-semibold text-neutral-900`)
 *   through `EntityLink`'s `md` size.
 *
 * @see docs/component-primitives.md
 */
import React from 'react';
import { Badge, EntityLink, ListRow } from '../shared';
import type { EntityType } from '../../contexts/NavigationContext';
import {
  HISTORY_GLYPH,
  HISTORY_THEN_COLUMN,
  HISTORY_TODAY_COLUMN,
  type HistoryRowFacts,
} from './history';

/** Props for {@link HistoryRow}. */
export interface HistoryRowProps {
  /** What the row names, unless the row says otherwise (`row.type`). */
  type: EntityType;
  /** The row, as facts. */
  row: HistoryRowFacts;
  /** Whether it is in the selection. */
  selected?: boolean;
  /** Tick or untick it; omit and the row draws no checkbox. */
  onToggleSelect?: (id: string) => void;
  /** What the view adds under the line: a read offered for this row, its answer. */
  children?: React.ReactNode;
}

/** The row's name: a link when it opens something, plain primary text when not. */
const Name: React.FC<{ type: EntityType | null; row: HistoryRowFacts }> = ({ type, row }) =>
  type === null ? (
    <p className="text-sm font-semibold break-words text-neutral-900" data-row-primary>
      {row.name ?? row.unnamed?.label ?? 'Name not logged'}
    </p>
  ) : (
    <div data-row-primary>
      <EntityLink
        type={type}
        id={row.id}
        name={row.name ?? undefined}
        size="md"
        unresolvedLabel={row.name === null ? (row.unnamed?.label ?? 'Name not logged') : undefined}
        unresolvedReason={
          row.unnamed?.reason ?? 'The events read named no name for it, only its id.'
        }
      />
    </div>
  );

/** The row. */
const HistoryRow: React.FC<HistoryRowProps> = ({
  type,
  row,
  selected = false,
  onToggleSelect,
  children,
}) => (
  <ListRow
    as="li"
    density="compact"
    selection={
      onToggleSelect
        ? {
            checked: selected,
            onToggle: () => onToggleSelect(row.id),
            label: `Select ${row.name ?? row.id}`,
          }
        : undefined
    }
  >
    <div className="flex items-start gap-(--sp-inline)">
      <div className="min-w-0 flex-1">
        <Name type={row.type === undefined ? type : row.type} row={row} />
        {(row.badge || row.detail) && (
          <p className="flex flex-wrap items-center gap-1 text-xs text-neutral-600">
            {row.badge && <Badge variant={row.badge.variant}>{row.badge.words}</Badge>}
            {row.detail && <span className="break-words">{row.detail}</span>}
          </p>
        )}
        {row.sentence && <span className="sr-only">{row.sentence}</span>}
        {children}
      </div>
      {row.marks && (
        <>
          <span aria-hidden="true" className={`${HISTORY_THEN_COLUMN} text-sm text-neutral-800`}>
            {HISTORY_GLYPH[row.marks.then]}
          </span>
          <span aria-hidden="true" className={`${HISTORY_TODAY_COLUMN} text-sm text-neutral-800`}>
            {HISTORY_GLYPH[row.marks.today ? 'held' : 'not-held']}
          </span>
        </>
      )}
    </div>
  </ListRow>
);

export default HistoryRow;
