/**
 * @module sidepanel/components/home/ask/Sentence
 * @description The Ask question as a sentence: the verb's fixed words, and a
 * control for every hole.
 *
 * An entity hole (user, group, app) is its own type-ahead — a
 * {@link SlotField} while it is empty or open, a {@link SlotPill} once it holds
 * a value. Any other hole is a pill that opens its picker under the sentence.
 *
 * Read straight off the verb's grammar, so what the reader sees, what `ready`
 * checks and where auto-advance lands cannot disagree. Keyed on the verb, so a
 * verb change re-forms the sentence word by word.
 */
import React from 'react';
import SlotPill from './SlotPill';
import SlotField from './SlotField';
import { GRAMMARS, type VerbId } from '../../../ask/grammar';
import {
  isEntityRef,
  SLOT_KIND,
  type EntityRef,
  type SlotId,
  type SlotMap,
} from '../../../ask/slots';
import type { Suggestion } from '../../../ask/suggest';
import type { JumpKind, JumpResult } from '../../../hooks/useJumpResolver';

/** What the sentence's entity fields need beyond the slot map. */
export interface SentenceFieldProps {
  /** Page, pins and recents for the open slot's kind. */
  suggestions: Suggestion[];
  /** Name searches, by kind. */
  searchers: Partial<Record<JumpKind, (query: string) => Promise<JumpResult[]>>>;
  /** Whether Home is on screen; gates the searches. */
  searchEnabled: boolean;
  /** Whether the open slot may take focus — only when the reader opened it. */
  takeFocus: boolean;
  /** Whether the open slot's own list may show; false while a narrower one is shown instead. */
  listOpen: boolean;
  /** Fill a slot. */
  onPick: (slot: SlotId, ref: EntityRef) => void;
  /** Empty a slot. */
  onClear: (slot: SlotId) => void;
  /** Open a slot, or close the open one with `null`. */
  onFocusSlot: (slot: SlotId | null) => void;
}

/** Props for {@link Sentence}. */
export interface SentenceProps {
  /** The verb whose sentence this is. */
  verb: VerbId;
  /** The shared slot map. */
  slots: SlotMap;
  /** The open slot. */
  activeSlot: SlotId | null;
  /** Id of the picker region a non-entity pill opens. */
  pickerId: string;
  /** Locked while a run reads the sentence. */
  disabled?: boolean;
  /** Open (or close) the picker on a slot. */
  onToggleSlot: (slot: SlotId) => void;
  /** The entity fields' wiring. */
  fields: SentenceFieldProps;
}

/**
 * Render the sentence.
 *
 * @param props - See {@link SentenceProps}.
 */
const Sentence: React.FC<SentenceProps> = ({
  verb,
  slots,
  activeSlot,
  pickerId,
  disabled,
  onToggleSlot,
  fields,
}) => (
  // `data-ask-sentence`: a field losing focus to another field here hands the
  // open slot on instead of closing it. `relative`: an open field's list spans
  // the sentence's width.
  <div
    key={verb}
    data-ask-sentence=""
    className="relative flex flex-wrap items-center gap-x-1.5 gap-y-2 text-lg font-semibold text-neutral-900"
  >
    {GRAMMARS[verb].map((token, i) => {
      if (token.t === 'word') {
        return (
          <span
            key={i}
            className="word-rise max-w-full"
            style={{ '--i': i } as React.CSSProperties}
          >
            {token.text}
          </span>
        );
      }
      const kind = SLOT_KIND[token.id];
      const value = slots[token.id];
      const active = activeSlot === token.id;
      const entity = kind !== 'attrPredicate' ? kind : null;
      const held = value && isEntityRef(value) ? value : undefined;
      return (
        <span key={i} className="word-rise max-w-full" style={{ '--i': i } as React.CSSProperties}>
          {entity && (!value || (active && !disabled)) ? (
            <SlotField
              // A new value starts the field over: nothing typed, the first row active.
              key={held?.id ?? 'empty'}
              kind={entity}
              placeholder={token.placeholder}
              value={held}
              active={active}
              takeFocus={fields.takeFocus}
              listOpen={fields.listOpen}
              suggestions={active ? fields.suggestions : []}
              search={fields.searchers[entity]}
              searchEnabled={fields.searchEnabled}
              disabled={disabled}
              onOpen={() => fields.onFocusSlot(token.id)}
              onClose={() => fields.onFocusSlot(null)}
              onPick={(ref) => fields.onPick(token.id, ref)}
              onClear={() => fields.onClear(token.id)}
            />
          ) : (
            <SlotPill
              kind={token.kind}
              placeholder={token.placeholder}
              value={value}
              active={active}
              pickerId={pickerId}
              disabled={disabled}
              onToggle={() => onToggleSlot(token.id)}
            />
          )}
        </span>
      );
    })}
  </div>
);

export default Sentence;
