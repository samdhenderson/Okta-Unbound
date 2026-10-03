/**
 * @module sidepanel/components/home/ask/ThenChips
 * @description The follow-up questions a settled answer offers.
 *
 * Each chip reads as the question it asks, with `…` where the reader still has
 * to choose: a chip carries only what the answer established, never a
 * counterpart picked for the reader (`ask/then`). Tapping one lands it in the
 * sentence, and runs it only when nothing is left to choose.
 */
import React from 'react';
import Button from '../../shared/Button';
import Eyebrow from '../../shared/Eyebrow';
import { questionText } from '../../../ask/copy';
import type { AskPrefill } from '../../../ask/then';

/** Props for {@link ThenChips}. */
export interface ThenChipsProps {
  /** The follow-ups, in order. */
  chips: AskPrefill[];
  /** Ask one. */
  onAsk: (prefill: AskPrefill) => void;
}

/**
 * Render the chips; nothing when there are none.
 *
 * @param props - See {@link ThenChipsProps}.
 */
const ThenChips: React.FC<ThenChipsProps> = ({ chips, onAsk }) =>
  chips.length === 0 ? null : (
    <div className="space-y-1.5">
      <Eyebrow as="h3">Then</Eyebrow>
      <ul className="flex flex-wrap gap-1.5">
        {chips.map((chip, i) => {
          const text = questionText(chip.verb, chip.slots);
          return (
            <li key={text} className="word-rise" style={{ '--i': i } as React.CSSProperties}>
              <Button size="xs" variant="secondary" onClick={() => onAsk(chip)}>
                {text}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );

export default ThenChips;
