/**
 * @module sidepanel/components/home/ask/Sentence
 * @description The Ask question as a sentence: the verb's fixed words, and a
 * {@link SlotPill} for every hole.
 *
 * Read straight off the verb's grammar, so what the reader sees, what `ready`
 * checks and where auto-advance lands cannot disagree. Keyed on the verb, so a
 * verb change re-forms the sentence word by word.
 */
import React from 'react';
import SlotPill from './SlotPill';
import { GRAMMARS, type VerbId } from '../../../ask/grammar';
import type { SlotId, SlotMap } from '../../../ask/slots';

/** Props for {@link Sentence}. */
export interface SentenceProps {
  /** The verb whose sentence this is. */
  verb: VerbId;
  /** The shared slot map. */
  slots: SlotMap;
  /** The slot the picker is open on. */
  activeSlot: SlotId | null;
  /** Id of the picker region the pills open. */
  pickerId: string;
  /** Locked while a run reads the sentence. */
  disabled?: boolean;
  /** Open (or close) the picker on a slot. */
  onToggleSlot: (slot: SlotId) => void;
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
}) => (
  <p
    key={verb}
    className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-lg font-semibold text-neutral-900"
  >
    {GRAMMARS[verb].map((token, i) => (
      <span key={i} className="word-rise max-w-full" style={{ '--i': i } as React.CSSProperties}>
        {token.t === 'word' ? (
          token.text
        ) : (
          <SlotPill
            kind={token.kind}
            placeholder={token.placeholder}
            value={slots[token.id]}
            active={activeSlot === token.id}
            pickerId={pickerId}
            disabled={disabled}
            onToggle={() => onToggleSlot(token.id)}
          />
        )}
      </span>
    ))}
  </p>
);

export default Sentence;
