/**
 * @module sidepanel/components/selection/panes/VerbList
 * @description The list every pane renders its verbs with: one row per verb,
 * naming what it acts on and what it costs, with the control that starts it.
 *
 * One component for all three panes, because a verb is data — the list knows
 * nothing about which verb it is holding beyond the descriptor
 * (`selection/verbs/types`).
 *
 * ## Two different absences, said differently
 *
 * A pane with no verbs *registered* and a pane whose verbs do not apply to this
 * selection are not the same fact, and reporting them with one sentence would
 * lose the reason. When verbs exist but none is available, the list names the
 * partitions they are waiting on — the reader's next action, rather than a bare
 * "nothing here" (`docs/claims.md`).
 */
import React from 'react';
import { Button, EmptyState, ListRow, typeNounForms } from '../../shared';
import { costSentence } from '../../../selection/verbs/costSentence';
import { availableVerbs, isVerbAvailable, missingKinds } from '../../../selection/verbs/registry';
import type { BasketVerb } from '../../../selection/verbs/types';
import type { SelectionBasket, SelectionKind } from '../../../selection/selectionStore';
import type { IconType } from '../../shared/Icon';

/** Props for {@link VerbList}. */
export interface VerbListProps {
  /** Every verb belonging to this pane, available or not. */
  verbs: readonly BasketVerb[];
  /** The live basket. */
  basket: SelectionBasket;
  /** Entities ticked per kind. An empty kind is absent, not zero. */
  counts: Partial<Record<SelectionKind, number>>;
  /** Start one. The pane's runner takes it from here. */
  onRun: (verb: BasketVerb) => void;
  /** Glyph for this pane's empty state. */
  emptyIcon: IconType;
  /** Heading when the pane holds no verbs at all. */
  emptyTitle: string;
  /** Sentence when the pane holds no verbs at all — the wiring absence. */
  emptyDescription: string;
}

/** `users, groups and rules` — the partitions a verb is still waiting on. */
function namedKinds(kinds: readonly SelectionKind[]): string {
  const nouns = kinds.map((kind) => typeNounForms[kind].other);
  if (nouns.length <= 1) return nouns.join('');
  return `${nouns.slice(0, -1).join(', ')} and ${nouns[nouns.length - 1]}`;
}

/**
 * The verbs of one pane, or the reason there are none to show.
 *
 * @param props - See {@link VerbListProps}.
 */
const VerbList: React.FC<VerbListProps> = ({
  verbs,
  basket,
  counts,
  onRun,
  emptyIcon,
  emptyTitle,
  emptyDescription,
}) => {
  // Nothing is wired yet. A different fact from "nothing applies", and it stays
  // true however the basket is filled, so it is said first.
  if (verbs.length === 0) {
    return <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} />;
  }

  const runnable = availableVerbs(verbs, counts, basket);

  if (runnable.length === 0) {
    // Two reasons a verb can be missing, and they are reported differently. An
    // empty partition explains itself — name the kind. An extra condition
    // cannot be inferred from the basket, so the verb's own sentence is quoted.
    const waiting = [...new Set(verbs.flatMap((verb) => missingKinds(verb, counts)))];
    const conditions = [
      ...new Set(
        verbs
          .filter(
            (verb) =>
              missingKinds(verb, counts).length === 0 && !isVerbAvailable(verb, counts, basket),
          )
          .map((verb) => verb.unavailableReason)
          .filter((reason): reason is string => reason !== undefined),
      ),
    ];

    const sentences = [
      waiting.length > 0 ? `Tick some ${namedKinds(waiting)} and these appear.` : null,
      ...conditions,
    ].filter((sentence): sentence is string => sentence !== null);

    return (
      <EmptyState
        icon={emptyIcon}
        title="Nothing here applies yet"
        description={sentences.join(' ')}
      />
    );
  }

  return (
    <div className="space-y-(--sp-inline)">
      {runnable.map((verb) => {
        const cost = verb.cost(basket);
        return (
          <ListRow key={verb.id}>
            <div className="flex items-start justify-between gap-(--sp-field)">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-neutral-900">{verb.title}</span>
                <span className="block text-xs text-neutral-600">{costSentence(cost)}</span>
              </span>
              {/* Secondary for every verb: this press opens a confirm and writes
                  nothing, so it is never red. `danger` is spent on the confirm
                  control alone, when the write warrants it (`writeTone`). */}
              <Button
                variant="secondary"
                size="sm"
                ariaLabel={verb.title}
                onClick={() => onRun(verb)}
              >
                {verb.label}
              </Button>
            </div>
          </ListRow>
        );
      })}
    </div>
  );
};

export default VerbList;
