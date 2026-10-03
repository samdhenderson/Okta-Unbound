/**
 * @module sidepanel/components/home/ask/SlotPicker
 * @description The tray's picker for one entity slot: a search field, then the
 * entities the reader has already been near — the open page, pins, recents.
 *
 * **Suggestions, never fills.** Every token here is something the reader taps;
 * the picker writes the slot only on that tap. Search results come from the
 * same type-ahead the jump bar uses.
 */
import React, { useState } from 'react';
import Input from '../../shared/Input';
import Button from '../../shared/Button';
import IconButton from '../../shared/IconButton';
import Icon from '../../shared/Icon';
import { useSlotSearch } from '../../../hooks/useSlotSearch';
import type { JumpResult } from '../../../hooks/useJumpResolver';
import type { Suggestion, SuggestionSource } from '../../../ask/suggest';
import type { EntityKind, EntityRef } from '../../../ask/slots';

/** The word a suggestion token is tagged with. */
const SOURCE_TAG: Readonly<Record<SuggestionSource, string>> = {
  page: 'This page',
  pin: 'Pinned',
  recent: 'Recent',
};

/** Props for {@link SlotPicker}. */
export interface SlotPickerProps {
  /** The region's id, which the active pill's `aria-controls` names. */
  id: string;
  /** What the slot holds. */
  kind: EntityKind;
  /** Page, pins and recents of that kind. */
  suggestions: Suggestion[];
  /** The kind's name search, when this build has one. */
  search?: (query: string) => Promise<JumpResult[]>;
  /** Whether the picker is on screen; gates the search. */
  enabled: boolean;
  /** Whether to take focus on mount — only when the reader opened it. */
  autoFocus: boolean;
  /** Whether the slot holds a value, so Clear has something to clear. */
  filled: boolean;
  /** Fill the slot. */
  onPick: (ref: EntityRef) => void;
  /** Empty the slot. */
  onClear: () => void;
}

const NOUN: Readonly<Record<EntityKind, string>> = { user: 'users', group: 'groups', app: 'apps' };
const SINGULAR: Readonly<Record<EntityKind, string>> = { user: 'user', group: 'group', app: 'app' };

/**
 * Render the picker.
 *
 * @param props - See {@link SlotPickerProps}.
 */
const SlotPicker: React.FC<SlotPickerProps> = ({
  id,
  kind,
  suggestions,
  search,
  enabled,
  autoFocus,
  filled,
  onPick,
  onClear,
}) => {
  const [query, setQuery] = useState('');
  const found = useSlotSearch(search, query, enabled);

  const results: EntityRef[] =
    found.status === 'done'
      ? found.results
          .filter((row) => row.kind === kind)
          .map((row) => ({ kind, id: row.id, name: row.name }))
      : [];

  return (
    <div id={id} role="group" aria-label={`Choose from ${NOUN[kind]}`} className="space-y-2">
      <div className="flex items-center gap-2">
        <Input
          value={query}
          onChange={setQuery}
          size="sm"
          type="search"
          ariaLabel={`Search ${NOUN[kind]}`}
          placeholder={`Search ${NOUN[kind]}`}
          icon={<Icon type="search" size="sm" />}
          autoFocus={autoFocus}
          className="flex-1 min-w-0"
        />
        {filled && (
          <IconButton label={`Clear ${SINGULAR[kind]}`} variant="ghost" size="sm" onClick={onClear}>
            <Icon type="close" size="sm" />
          </IconButton>
        )}
      </div>
      <ul className="flex flex-wrap gap-1.5" aria-live="polite">
        {(query.trim() ? [] : suggestions).map((suggestion, i) => (
          <li
            key={`${suggestion.source}:${suggestion.ref.id}`}
            className="word-rise"
            style={{ '--i': i } as React.CSSProperties}
          >
            <Button size="xs" variant="secondary" onClick={() => onPick(suggestion.ref)}>
              <span className="text-neutral-500 font-normal">{SOURCE_TAG[suggestion.source]}</span>
              <span>{suggestion.ref.name}</span>
            </Button>
          </li>
        ))}
        {results.map((ref, i) => (
          <li
            key={`result:${ref.id}`}
            className="word-rise"
            style={{ '--i': i } as React.CSSProperties}
          >
            <Button size="xs" variant="secondary" onClick={() => onPick(ref)}>
              {ref.name}
            </Button>
          </li>
        ))}
      </ul>
      {found.status === 'searching' && <p className="text-xs text-neutral-500">Searching…</p>}
      {found.status === 'failed' && (
        <p className="text-xs text-danger-text">The search failed. Nothing was matched.</p>
      )}
      {found.status === 'done' && results.length === 0 && (
        <p className="text-xs text-neutral-600">
          No {NOUN[kind]} match “{found.query}”.
        </p>
      )}
      {found.status === 'idle' && !query.trim() && suggestions.length === 0 && (
        <p className="text-xs text-neutral-600">Type to search {NOUN[kind]}.</p>
      )}
    </div>
  );
};

export default SlotPicker;
