/**
 * @module sidepanel/components/selection/panes/ReportsPane
 * @description The Selection rung's **Reports** pane: the read-only questions a selection
 * can be asked, rendered from the verb registry.
 *
 * @remarks
 * - The pane always renders, empty or not, for the same reason as the Actions pane: a
 *   pane that vanished would move the strip under the reader.
 * - A report answers as a CSV, not as a table on screen. A 400px pane cannot hold a wide
 *   table honestly, and a truncated preview would state something about a set the reader
 *   cannot see (`docs/claims.md`).
 *
 * @see docs/selection-verbs.md
 */
import React from 'react';
import VerbList from './VerbList';
import type { BasketVerb } from '../../../selection/verbs/types';
import type { SelectionBasket, SelectionKind } from '../../../selection/selectionStore';

/** Props for {@link ReportsPane}. */
export interface ReportsPaneProps {
  /** Every `read` verb in the registry, available or not. */
  verbs: readonly BasketVerb[];
  /** The live basket. */
  basket: SelectionBasket;
  /** Entities ticked per kind. An empty kind is absent, not zero. */
  counts: Partial<Record<SelectionKind, number>>;
  /** Start one. */
  onRun: (verb: BasketVerb) => void;
}

/** The Reports pane. */
const ReportsPane: React.FC<ReportsPaneProps> = ({ verbs, basket, counts, onRun }) => (
  <div role="tabpanel" aria-label="Reports">
    <VerbList
      verbs={verbs}
      basket={basket}
      counts={counts}
      onRun={onRun}
      emptyIcon="chart"
      emptyTitle="No reports yet"
      emptyDescription="Read-only answers about a selection are reported here — overlap between groups, MFA enrolment, what a rule would change. None are wired yet, so there is nothing to ask."
    />
  </div>
);

export default ReportsPane;
