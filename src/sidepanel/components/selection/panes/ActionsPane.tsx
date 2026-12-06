/**
 * @module sidepanel/components/selection/panes/ActionsPane
 * @description The Selection rung's **Actions** pane: the verbs that spend a selection,
 * rendered from the verb registry.
 *
 * @remarks
 * - The pane always renders, empty or not, and its empty state says why it is empty. A
 *   tab that gained a seat as each verb landed would move the strip under the reader.
 * - Apps and policies get no verbs. This panel only reads them, and the pane's empty
 *   copy states that.
 *
 * @see docs/selection-verbs.md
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

/** The Actions pane. */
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
