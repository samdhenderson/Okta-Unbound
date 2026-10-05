/**
 * @module sidepanel/components/home/ask/AskCard
 * @description Home's Ask card: pick a verb, complete the sentence, run it.
 *
 * Each user, group or app slot in the sentence is its own type-ahead; the
 * band under it holds the attribute and narrower pickers, the run and the answer.
 *
 * Composes and does not decide: the sentence's rules live in `sidepanel/ask/`
 * and its wiring in {@link module:sidepanel/hooks/useHomeAsk}. A complete
 * sentence whose quote is cheap answers itself (ADR-0013); one that waits for
 * Run shows what running will cost beside it (ADR-0007). A scan line crosses
 * the card's top edge while a run reads.
 */
import React, { useId } from 'react';
import VerbStrip from './VerbStrip';
import Sentence from './Sentence';
import AskTray from './AskTray';
import type { UseHomeAsk } from '../../../hooks/useHomeAsk';
import type { JumpKind, JumpResult } from '../../../hooks/useJumpResolver';

/** Props for {@link AskCard}. */
export interface AskCardProps {
  /** The card's state and actions. */
  ask: UseHomeAsk;
  /** Name searches, by kind, for the slot pickers. */
  searchers: Partial<Record<JumpKind, (query: string) => Promise<JumpResult[]>>>;
  /** Whether Home is on screen. */
  isActive: boolean;
}

/**
 * Render the card.
 *
 * @param props - See {@link AskCardProps}.
 */
const AskCard: React.FC<AskCardProps> = ({ ask, searchers, isActive }) => {
  const pickerId = useId();
  const { state } = ask;
  const running = state.run.status === 'running';

  return (
    <section aria-label="Ask" className="relative bg-white border border-neutral-200 rounded-md">
      {/* Not clipped by the card, which an open slot's list hangs out of: the scan
          line clips itself and keeps to the card's top corners. */}
      <div aria-hidden="true" className="h-0.5 overflow-hidden rounded-t-md">
        {running && <div className="h-full w-[30%] bg-primary animate-scan" />}
      </div>
      <div className="px-(--sp-card) pt-2 pb-(--sp-card) space-y-3">
        <VerbStrip
          verbs={ask.verbs}
          active={state.verb}
          onPick={ask.pickVerb}
          runOffered={ask.runOffered}
          running={running}
          cost={ask.cost}
          onRun={ask.run}
        />
        <Sentence
          verb={state.verb}
          slots={state.slots}
          activeSlot={state.activeSlot}
          pickerId={pickerId}
          disabled={running}
          // A second tap closes the reader's own picker; a tap on one the page
          // opened brings it into focus instead.
          onToggleSlot={(slot) =>
            ask.focusSlot(state.activeSlot === slot && state.pickerFocus ? null : slot)
          }
          fields={{
            suggestions: ask.suggestions,
            searchers,
            searchEnabled: isActive,
            takeFocus: state.pickerFocus,
            // A card's narrower list for the slot shows under the sentence instead.
            listOpen: ask.scoped.kind === 'none',
            onPick: ask.fill,
            onClear: ask.clear,
            onFocusSlot: ask.focusSlot,
          }}
        />
        {/* The quote of what Run will do — shown while Run is on offer. */}
        {ask.runOffered && <p className="text-xs text-neutral-600">{ask.cost}</p>}
      </div>
      <AskTray ask={ask} pickerId={pickerId} />
    </section>
  );
};

export default AskCard;
