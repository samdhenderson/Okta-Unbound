/**
 * @module sidepanel/components/selection/panes/ActionsPane
 * @description The Selection rung's **Actions** pane — the verbs that spend a
 * selection, rendered from the verb registry.
 *
 * The pane exists whether or not it holds anything, and says which of the two
 * absences it is in. A tab strip that grew a seat as each verb landed would be
 * chrome that reshuffles under the reader, which is the thing panes were chosen
 * to prevent; an empty pane that names what belongs in it costs one sentence and
 * never moves.
 *
 * Apps and policies get no verbs at all: this panel only ever reads them, so a
 * ticked app has nothing here to do. That is stated once, in the pane's own
 * copy, rather than implied by an absence.
 */
import React from 'react';
import VerbList from './VerbList';
import type { BasketVerb } from '../../../selection/verbs/types';
import type { SelectionBasket, SelectionKind } from '../../../selection/selectionStore';

/** Props for {@link ActionsPane}. */
export interface ActionsPaneProps {
  /** Every `write` verb in the registry, available or not. */
  verbs: readonly BasketVerb[];
  /** The live basket. */
  basket: SelectionBasket;
  /** Entities ticked per kind. An empty kind is absent, not zero. */
  counts: Partial<Record<SelectionKind, number>>;
  /** Start one. */
  onRun: (verb: BasketVerb) => void;
}

/**
 * The Actions pane.
 *
 * @param props - See {@link ActionsPaneProps}.
 */
const ActionsPane: React.FC<ActionsPaneProps> = ({ verbs, basket, counts, onRun }) => (
  <div role="tabpanel" aria-label="Actions">
    <VerbList
      verbs={verbs}
      basket={basket}
      counts={counts}
      onRun={onRun}
      emptyIcon="bolt"
      emptyTitle="No actions yet"
      emptyDescription="Verbs that spend a selection run here — membership changes, rule switches, profile edits. None are wired yet, so there is nothing to run. Apps and policies have none at all: this panel only reads them."
    />
  </div>
);

export default ActionsPane;
