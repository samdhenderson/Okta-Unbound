/**
 * @module sidepanel/components/selection/panes/ReportsPane
 * @description The Selection rung's **Reports** pane — the read-only questions
 * a selection can be asked, rendered from the verb registry.
 *
 * Like {@link module:sidepanel/components/selection/panes/ActionsPane}, the
 * seat is held before it is filled: a pane that named nothing and vanished
 * would move the strip under the reader every time a report landed.
 *
 * A report answers in a CSV rather than a table on screen. A 400px pane cannot
 * hold a wide table honestly, and a truncated preview is a claim about a set the
 * reader cannot see (`docs/claims.md`).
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

/**
 * The Reports pane.
 *
 * @param props - See {@link ReportsPaneProps}.
 */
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
