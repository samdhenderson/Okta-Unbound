/**
 * @module sidepanel/components/entityActivity/HistoryList
 * @description A list of the people, groups, apps or rules an Activity picture
 * names, on the list-controls pattern every other list in the panel uses: a
 * heading, a summary, a count row (with **Select**, *Select all shown* and
 * *Deselect shown* where the rows tick), filter pills, the first eight rows then
 * *Show N more*.
 *
 * @remarks
 * - Ticks go to the panel-wide selection by `{kind, id}`, so a group ticked elsewhere draws
 *   ticked here, and a group ticked here is ready for *Add to groups*.
 * - *Select all shown* acts on what the pills show, not only on the rows revealed, and its
 *   title says so. A batch the basket refuses adds nothing and says why.
 * - A pill is offered only while it narrows the list (some rows in it, some not): above six
 *   rows, and, however short the list, for a pill marked `always` (a moment's own change), so
 *   *Removed here* is one press away whenever other rows sit beside it.
 * - A new moment starts the list over: no pill, no notice, eight rows. A pill whose rows are
 *   gone is dropped rather than left showing nothing.
 * - A list read around a moment carries `columns`: a then and a today glyph per row, a
 *   two-line head naming the moment's day and time, and a one-line key.
 * - A list with no rows draws its heading and why (`empty`), never an empty count row. A
 *   withheld list is not drawn here; the caller states the reason in its place.
 *
 * @see docs/component-primitives.md
 */
import React, { useMemo, useState } from 'react';
import {
  Button,
  FilterPill,
  ListCountRow,
  SelectModeScope,
  useSelectMode,
  type SelectAllBoundary,
} from '../shared';
import type { EntityType } from '../../contexts/NavigationContext';
import { useRungSelection } from '../../selection/useRungSelection';
import { SELECTION_LIMIT } from '../../selection/selectionStore';
import HistoryRow from './HistoryRow';
import {
  HISTORY_GLYPH,
  HISTORY_THEN_COLUMN,
  HISTORY_TODAY_COLUMN,
  type HistoryColumns,
  type HistoryMark,
  type HistoryPill,
  type HistoryRowFacts,
} from './history';

/** Rows drawn before *Show N more*. */
const ROWS_SHOWN = 8;
/** Rows above which every pill is offered. */
const PILLS_FROM = 6;

/** Props for {@link HistoryList}. */
export interface HistoryListProps {
  /** The heading: *Groups at Thu, Dec 3, 09:03 AM*, *People*. */
  heading: string;
  /** What the rows belong to (the moment, the stop); a new key starts the list over. */
  momentKey: string;
  /** What the rows name, and what they tick into the selection as. */
  type: EntityType;
  /** The rows, in order. */
  rows: readonly HistoryRowFacts[];
  /** The noun, singular and plural: `['group', 'groups']`. */
  noun: readonly [string, string];
  /** The pills, in order; one is offered only while a row holds its bucket. */
  pills: readonly HistoryPill[];
  /** One line under the heading: what the list holds. */
  summary?: string;
  /** Then and today, for a list read around a moment. */
  columns?: HistoryColumns;
  /** Rows tick into the selection. Off for a kind with no basket verb (rules). */
  selectable?: boolean;
  /** What the view adds under one row's line (a read offered for it). */
  extra?: (row: HistoryRowFacts) => React.ReactNode;
  /** Why the list has no rows, said under its heading in place of the list. */
  empty?: string;
}

/** The glyph key, in the columns' order of meaning. */
const KEY_ORDER: readonly HistoryMark[] = ['held', 'not-held', 'removed', 'added'];

/** The columns' head and key. */
const ColumnHead: React.FC<{ columns: HistoryColumns }> = ({ columns }) => (
  <div aria-hidden="true" className="space-y-1 px-(--sp-row-x) text-xs text-neutral-600">
    <p className="flex flex-wrap gap-x-(--sp-field)">
      {KEY_ORDER.map((mark) => (
        <span key={mark} className="whitespace-nowrap">
          {`${HISTORY_GLYPH[mark]} ${columns.key[mark]}`}
        </span>
      ))}
    </p>
    <div className="flex items-end justify-end gap-(--sp-inline)">
      {/* Centred and unwrapped: a long day overhangs its column evenly rather than wrapping. */}
      <span className={`${HISTORY_THEN_COLUMN} flex flex-col items-center whitespace-nowrap`}>
        <span>{columns.then[0]}</span>
        <span>{columns.then[1]}</span>
      </span>
      <span className={HISTORY_TODAY_COLUMN}>Today</span>
    </div>
  </div>
);

/** The list. */
const HistoryList: React.FC<HistoryListProps> = ({
  heading,
  momentKey,
  type,
  rows,
  noun,
  pills,
  summary,
  columns,
  selectable = true,
  extra,
  empty,
}) => {
  const selectMode = useSelectMode();
  const [state, setState] = useState({
    key: momentKey,
    bucket: null as string | null,
    revealed: ROWS_SHOWN,
    notice: null as string | null,
  });
  // A new moment starts over, derived during render rather than in an effect.
  if (state.key !== momentKey) {
    setState({ key: momentKey, bucket: null, revealed: ROWS_SHOWN, notice: null });
  }
  const entities = useMemo(
    () => rows.map((row) => ({ id: row.id, name: row.name ?? row.id })),
    [rows],
  );
  const selection = useRungSelection(type, entities, (entity) => entity.name);

  // A pill is offered only while it would narrow the list: some rows in it, some not.
  const present = pills.filter(
    (pill) =>
      rows.some((row) => row.bucket === pill.bucket) &&
      rows.some((row) => row.bucket !== pill.bucket),
  );
  // A pill whose rows are gone (a re-read) is dropped, never left showing nothing.
  const bucket = present.some((pill) => pill.bucket === state.bucket) ? state.bucket : null;
  const showPills =
    present.some((pill) => pill.always) || (rows.length > PILLS_FROM && present.length > 1);
  const filtered = bucket ? rows.filter((row) => row.bucket === bucket) : rows;
  const visible = filtered.slice(0, state.revealed);
  const [one, many] = noun;
  const patch = (next: Partial<typeof state>) => setState((was) => ({ ...was, ...next }));

  const anyShownSelected = filtered.some((row) => selection.selectedIds.has(row.id));
  const boundary: SelectAllBoundary =
    filtered.length === 0
      ? 'none-selectable'
      : filtered.every((row) => selection.selectedIds.has(row.id))
        ? 'all-taken'
        : 'available';
  const scope = bucket ? `the ${many} the filter shows` : `every ${one} in this list`;

  if (rows.length === 0)
    return (
      <section aria-label={heading}>
        <h3 className="text-sm font-semibold text-neutral-900">{heading}</h3>
        <p className="text-xs text-neutral-600">{empty ?? summary}</p>
      </section>
    );

  return (
    <SelectModeScope mode={selectMode}>
      <section aria-label={heading} className="space-y-(--sp-field)">
        <div>
          <h3 className="text-sm font-semibold text-neutral-900">{heading}</h3>
          {summary && <p className="text-xs text-neutral-600">{summary}</p>}
        </div>
        {showPills && (
          <div className="flex flex-wrap gap-(--sp-inline)">
            <FilterPill active={bucket === null} onClick={() => patch({ bucket: null })}>
              All
            </FilterPill>
            {present.map((pill) => (
              <FilterPill
                key={pill.bucket}
                active={bucket === pill.bucket}
                onClick={() => patch({ bucket: pill.bucket })}
              >
                {pill.words}
              </FilterPill>
            ))}
          </div>
        )}
        <div>
          <ListCountRow
            shown={visible.length}
            of={filtered.length}
            selected={selectable ? selection.selectedIds.size : undefined}
            selectMode={selectable ? selectMode : undefined}
            selection={
              selectable
                ? {
                    boundary,
                    anyShownSelected,
                    onSelectShown: () => {
                      const outcome = selection.selectShown(filtered.map((row) => row.id));
                      patch({
                        notice:
                          outcome.refused > 0
                            ? `Selecting ${outcome.refused.toLocaleString()} ${many} would take the selection past its limit of ${SELECTION_LIMIT.toLocaleString()}, so nothing changed.`
                            : null,
                      });
                    },
                    onDeselectShown: () => selection.deselectShown(filtered.map((row) => row.id)),
                    selectShownTitle: `Add ${scope} to the selection, including rows not yet revealed`,
                    deselectShownTitle: `Untick ${scope}; ${many} ticked elsewhere stay ticked`,
                  }
                : undefined
            }
          />
          {state.notice && (
            <p role="status" className="mb-(--sp-toolbar) text-xs text-neutral-800">
              {state.notice}
            </p>
          )}
          {columns && <ColumnHead columns={columns} />}
          <ul className="space-y-1">
            {visible.map((row) => (
              <HistoryRow
                key={row.id}
                type={type}
                row={row}
                selected={selectable && selection.selectedIds.has(row.id)}
                onToggleSelect={selectable ? selection.toggleSelect : undefined}
              >
                {extra?.(row)}
              </HistoryRow>
            ))}
          </ul>
          {filtered.length > visible.length && (
            <Button variant="ghost" size="sm" onClick={() => patch({ revealed: filtered.length })}>
              {`Show ${(filtered.length - visible.length).toLocaleString()} more`}
            </Button>
          )}
        </div>
      </section>
    </SelectModeScope>
  );
};

export default HistoryList;
