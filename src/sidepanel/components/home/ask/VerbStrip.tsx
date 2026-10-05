/**
 * @module sidepanel/components/home/ask/VerbStrip
 * @description The Ask card's verbs, one pill each, with Run at the end of the
 * same row.
 *
 * The pills are a radio group: one verb is chosen at a time. Only the chosen
 * pill shows its label, which unfurls; the rest are icons with the label as
 * their accessible name. Run is there only while it is on offer — a complete
 * sentence whose quote waits for the reader (ADR-0013) — and its title quotes
 * what running will spend (ADR-0007), the same sentence the card prints under it.
 */
import React from 'react';
import { VERB_ICON } from './verbIcons';
import Icon from '../../shared/Icon';
import Button from '../../shared/Button';
import StretchedButton from '../../shared/StretchedButton';
import type { VerbId } from '../../../ask/grammar';
import { VERB_LABEL } from '../../../ask/copy';

/** The keys that move a radio group's choice, and which way. */
const STEP: Readonly<Record<string, 1 | -1>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * Arrow keys move the choice and the focus together, wrapping at the ends —
 * the radio group keyboard contract, with the group as one Tab stop.
 */
function moveChoice(
  event: React.KeyboardEvent<HTMLElement>,
  verbs: readonly VerbId[],
  active: VerbId,
  onPick: (verb: VerbId) => void,
) {
  const step = STEP[event.key];
  if (!step || verbs.length === 0) return;
  event.preventDefault();
  const next = (verbs.indexOf(active) + step + verbs.length) % verbs.length;
  const verb = verbs[next];
  if (!verb) return;
  onPick(verb);
  event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
}

/** Props for {@link VerbStrip}. */
export interface VerbStripProps {
  /** The verbs offered, in order. */
  verbs: readonly VerbId[];
  /** The chosen verb. */
  active: VerbId;
  /** Choose a verb. */
  onPick: (verb: VerbId) => void;
  /** Whether Run is on offer; it is omitted otherwise. */
  runOffered: boolean;
  /** Whether a run is in flight. */
  running: boolean;
  /** What a run will spend, in words. */
  cost: string;
  /** Run the sentence. */
  onRun: () => void;
}

/**
 * Render the strip.
 *
 * @param props - See {@link VerbStripProps}.
 */
const VerbStrip: React.FC<VerbStripProps> = ({
  verbs,
  active,
  onPick,
  runOffered,
  running,
  cost,
  onRun,
}) => (
  <div className="flex items-center gap-2">
    <div
      onKeyDown={running ? undefined : (event) => moveChoice(event, verbs, active, onPick)}
      role="radiogroup"
      aria-label="Question"
      className="flex flex-1 min-w-0 gap-1 overflow-hidden"
    >
      {verbs.map((verb) => {
        const chosen = verb === active;
        return (
          <span
            key={verb}
            className={`relative inline-flex items-center gap-1.5 h-9 px-2 rounded-md shrink-0 transition-colors duration-(--dur-quick) ${
              chosen ? 'bg-primary-light text-primary-text' : 'text-neutral-600 hover:bg-neutral-50'
            }`}
          >
            <StretchedButton
              label={VERB_LABEL[verb]}
              checked={chosen}
              tabIndex={chosen ? 0 : -1}
              disabled={running}
              onClick={() => onPick(verb)}
            />
            <span key={String(chosen)} className={chosen ? 'animate-pop' : undefined}>
              <Icon type={VERB_ICON[verb]} size="sm" />
            </span>
            <span
              aria-hidden="true"
              data-open={String(chosen)}
              className="unfurl text-sm font-semibold"
              style={{ '--unfurl-max': '72px' } as React.CSSProperties}
            >
              {VERB_LABEL[verb]}
            </span>
          </span>
        );
      })}
    </div>
    {runOffered && (
      <Button
        variant="primary"
        size="sm"
        icon="chevron-right"
        iconPosition="right"
        title={`${VERB_LABEL[active]} · ${cost}`}
        onClick={onRun}
      >
        Run
      </Button>
    )}
  </div>
);

export default VerbStrip;
