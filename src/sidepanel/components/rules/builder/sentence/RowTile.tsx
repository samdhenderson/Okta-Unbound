/**
 * @module sidepanel/components/rules/builder/sentence/RowTile
 * @description One sentence row: a focusable list item holding the row's tile
 * — ⋮⋮, its wrapping token run, its ⋯ — then the notes under it and whatever
 * picker it has open.
 *
 * Not `ListRow`: that is the chrome for a row in a scrolling list of entities,
 * with a fixed density and the list typography contract (`docs/component-primitives.md`).
 * A sentence row is an editor: a token run of fields, selects and chips that
 * wraps to several lines, nested inside a group's rail, with pickers opening in
 * flow beneath it. Neither the density nor the typography fits, and `ListRow`
 * has no slot for a picker below the row.
 *
 * A row with no group around it (the whole of an unparseable expression) has
 * no ⋯ menu: every verb on it would be refused.
 *
 * Keyboard: the item is a tab stop named for the row (`rowName`). Alt+↑/↓
 * moves it (`moveRow`); Delete or Backspace on the item itself — never inside
 * a field — deletes it. Focus follows the moved row, or goes to the row that
 * took a deleted row's place (`sentenceFocus`).
 */
import React, { useRef } from 'react';
import { DragHandle, MenuButton, type MenuEntry } from '../../../shared';
import { summarizeRow } from '../../../../../shared/rules/builder/sentence/summary';
import type { Placed } from '../../../../../shared/rules/builder/sentence/editKit';
import type { SentenceMembership } from '../../../../../shared/rules/builder/sentence/types';
import { rowName } from './blockName';
import RowNotes from './RowNotes';
import RowPanels from './RowPanels';
import { useSentence } from './sentenceContext';
import { moreActionsFor } from './sentenceLabels';
import { pathKey, samePath } from './treePaths';
import { rowMenu } from './rowMenu';
import type { RowPanelControl } from './useRowPanel';
import { spotKey, type DropSpot } from './useSentenceDrag';

/** How a row's tile is drawn. */
export type TileVariant = 'tile' | 'kept' | 'header';

const TILE_CLASSES: Record<TileVariant, string> = {
  tile: 'bg-canvas',
  kept: 'border border-dashed border-neutral-300 bg-white',
  header: '',
};

/** Props for {@link RowTile}. */
interface RowTileProps {
  /** The row, with its group. */
  placed: Placed;
  /** How its tile is drawn. */
  variant?: TileVariant;
  /** The row's panel. */
  control: RowPanelControl;
  /** The row's token run. */
  children: React.ReactNode;
  /** Lines under the token run, inside the tile (a kept row's reason). */
  below?: React.ReactNode;
  /** The membership row, for its add-group search. */
  membership?: SentenceMembership;
  /** Open the subject's picker, for the unknown-attribute warning's link. */
  onChooseSubject?: () => void;
  /** Where a drag over the tile drops, when not before or after the row (a group's header). */
  tileSpot?: DropSpot;
  /** What follows the row inside its item: a group's rows. */
  nested?: React.ReactNode;
}

/** Whether a key event comes from a field, which keeps its own keys. */
const inField = (target: EventTarget): boolean =>
  target instanceof HTMLElement && !!target.closest('input, textarea, select');

/** The 2px line a drag over the row draws. */
export const DropLine: React.FC<{ at: 'top' | 'bottom' }> = ({ at }) => (
  <span
    aria-hidden="true"
    className={`pointer-events-none absolute inset-x-0 h-0.5 rounded-sm bg-primary ${at === 'top' ? 'top-0' : 'bottom-0'}`}
  />
);

/**
 * A sentence row.
 *
 * @param props - See {@link RowTileProps}.
 */
const RowTile: React.FC<RowTileProps> = ({
  placed,
  variant = 'tile',
  control,
  children,
  below,
  membership,
  onChooseSubject,
  tileSpot,
  nested,
}) => {
  const { editing, actions, drag, offer, top, helpId } = useSentence();
  const { item, parent, index } = placed;
  const { path } = item;
  const key = pathKey(path);
  const menuButton = useRef<HTMLButtonElement>(null);
  const name = rowName(item, editing.tree, editing.source);
  const items: MenuEntry[] = rowMenu({ placed, sentence: editing.sentence, offer, actions, top });
  const menuLabel = moreActionsFor(summarizeRow(item));
  const menuOpen = control.panel?.kind === 'menu';
  const line = drag.lineAt(key);
  const headLine = tileSpot ? drag.lineAt(spotKey(tileSpot)) : null;
  const dragged = drag.dragging !== null && samePath(drag.dragging, path);

  const onKeyDown = (event: React.KeyboardEvent<HTMLLIElement>) => {
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      if (inField(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      actions.move(path, event.key === 'ArrowUp' ? 'up' : 'down');
      return;
    }
    if (
      (event.key === 'Delete' || event.key === 'Backspace') &&
      event.target === event.currentTarget
    ) {
      event.preventDefault();
      event.stopPropagation();
      actions.remove(path);
    }
  };

  return (
    <li
      tabIndex={0}
      aria-label={name}
      aria-describedby={helpId}
      data-block-path={key}
      onKeyDown={onKeyDown}
      className={`relative flex min-w-0 flex-col gap-1 rounded-md py-1 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${dragged ? 'opacity-40' : ''}`}
      {...(parent ? drag.over({ kind: 'row', path, group: parent.path, index }) : {})}
    >
      {(line === 'before' || headLine === 'before') && <DropLine at="top" />}
      <div
        className={`relative flex min-w-0 items-start gap-1.5 rounded-md p-1.5 ${TILE_CLASSES[variant]}`}
        {...(tileSpot ? drag.over(tileSpot) : {})}
      >
        {headLine === 'after' && <DropLine at="bottom" />}
        <DragHandle name={name} draggable onDragStart={drag.start(path)} onDragEnd={drag.end} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</div>
          {below}
        </div>
        {parent && (
          <MenuButton
            label={menuLabel}
            open={menuOpen}
            onOpenChange={(open) =>
              open ? control.open({ kind: 'menu' }, menuButton.current) : control.close()
            }
            menuId={control.id}
            buttonRef={menuButton}
          />
        )}
      </div>
      <RowNotes item={item} onChooseSubject={onChooseSubject} />
      <RowPanels
        row={path}
        control={control}
        menu={{ label: menuLabel, items }}
        membership={membership}
      />
      {nested}
      {line === 'after' && <DropLine at="bottom" />}
    </li>
  );
};

export default RowTile;
