/**
 * @module sidepanel/components/home/spine/KindChooser
 * @description The one-kind chooser a task row opens when no subject answers it: pick the user,
 * group, app, rule or policy, and the row's page opens on it. A row between two entities opens
 * it twice in place, the second time without the first pick on offer.
 *
 * @remarks
 * - Built on the shared `Popover`, so it opens in flow, directly below the row that opened it,
 *   takes focus into its search field, and closes on Escape, an outside press or tabbing out,
 *   handing focus back to the row.
 * - Before anything is typed it offers what the reader is already near, and nothing is read for
 *   it: the Okta tab's entity first when it is this kind, then pins of this kind.
 * - Typing searches with the jump bar's own searchers and floor (`useSlotSearch`: three
 *   characters, the same debounce), so it spends exactly what the jump bar spends.
 * - A search that rejects says it did not finish. One that resolves empty says it returned
 *   nothing, never that nothing matches, because the group and user searchers resolve empty on
 *   a failure too.
 */
import React, { useState } from 'react';
import Popover, { type PopoverSection } from '../../shared/Popover';
import { useSlotSearch } from '../../../hooks/useSlotSearch';
import { JUMP_SEARCH_MIN_CHARS, type JumpResult } from '../../../hooks/useJumpResolver';
import type { ChooserKind, Picked } from './taskRegistry';

/** The plural each kind is searched as. */
const NOUN: Readonly<Record<ChooserKind, string>> = {
  user: 'users',
  group: 'groups',
  app: 'apps',
  rule: 'rules',
  policy: 'policies',
};

/** Props for {@link KindChooser}. */
export interface KindChooserProps {
  /** The panel's DOM id: the row's `aria-controls`. */
  id: string;
  /** The kind to choose. */
  kind: ChooserKind;
  /** The task that opened it, shown as its heading. */
  title: string;
  /** What the destination will read, stated before anything is chosen. */
  note?: string;
  /** This kind's name search, or `undefined` when the build has none. */
  search: ((query: string) => Promise<JumpResult[]>) | undefined;
  /** Whether Home is on screen. A hidden Home searches nothing. */
  searchEnabled: boolean;
  /** The Okta tab's entity, offered first when it is this kind. */
  tabEntity: Picked | null;
  /** Pins of this kind, in pin order. */
  pins: readonly Picked[];
  /** An id never offered: the first pick, when this is the second of its kind. */
  exclude?: string;
  /** The row that opened it: focus returns there. */
  returnFocusTo: React.RefObject<HTMLElement | null>;
  /** Choose an entity. The chooser closes first. */
  onPick: (picked: Picked) => void;
  /** Close without choosing. */
  onClose: () => void;
}

/**
 * Render the chooser, open.
 *
 * @param props - See {@link KindChooserProps}.
 */
const KindChooser: React.FC<KindChooserProps> = ({
  id,
  kind,
  title,
  note,
  search,
  searchEnabled,
  tabEntity,
  pins,
  exclude,
  returnFocusTo,
  onPick,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const found = useSlotSearch(search, query, searchEnabled);
  const noun = NOUN[kind];
  const typed = query.trim();

  const option = (picked: Picked, meta?: string) => ({
    id: `${picked.kind}:${picked.id}`,
    label: picked.name,
    meta,
    onSelect: () => onPick(picked),
  });

  const tabOption =
    tabEntity && tabEntity.kind === kind && tabEntity.id !== exclude ? [option(tabEntity)] : [];
  const pinOptions = pins
    .filter(
      (pin) => pin.kind === kind && pin.id !== exclude && !(tabEntity && pin.id === tabEntity.id),
    )
    .map((pin) => option(pin));
  const results =
    found.status === 'done'
      ? found.results
          .filter((row) => row.kind === kind && row.id !== exclude)
          .map((row) => option({ kind, id: row.id, name: row.name }, row.secondary))
      : [];

  const sections: PopoverSection[] = typed
    ? [{ id: 'results', options: results }]
    : [
        { id: 'tab', title: 'Okta tab', options: tabOption },
        { id: 'pinned', title: 'Pinned', options: pinOptions },
      ];

  let status: string;
  if (!search) status = `This panel cannot search ${noun}.`;
  else if (typed.length === 0)
    status = `Type ${JUMP_SEARCH_MIN_CHARS} characters to search ${noun}.`;
  else if (typed.length < JUMP_SEARCH_MIN_CHARS)
    status = `Keep typing: a search starts at ${JUMP_SEARCH_MIN_CHARS} characters.`;
  else if (found.status === 'searching') status = 'Searching…';
  else if (found.status === 'failed') status = 'The search did not finish.';
  else if (found.status === 'done' && results.length === 0)
    status = `The search returned no ${noun} for “${found.query}”.`;
  else status = '';

  return (
    <Popover
      id={id}
      open
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      label={`Choose from ${noun}`}
      title={title}
      search={{
        value: query,
        onChange: setQuery,
        label: `Search ${noun}`,
        placeholder: `Search ${noun} by name`,
      }}
      sections={sections}
      footer={
        <div className="space-y-1 px-2 pb-1 text-xs text-neutral-600">
          <p role="status">{status}</p>
          {note && <p>{note}</p>}
        </div>
      }
    />
  );
};

export default KindChooser;
