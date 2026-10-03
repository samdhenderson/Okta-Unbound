/**
 * @module sidepanel/selection/SelectionSummary
 * @description The selection basket's count, connected to the store, for the
 * chrome band.
 *
 * A container and nothing else: it subscribes to the basket and hands the numbers
 * to {@link SelectionSummaryButton}, which knows how to draw them. The split is
 * what keeps the subscription **narrow**. A tick happens on every checkbox press
 * anywhere in the panel, and if `App` or the panel top read the basket directly,
 * every one of those presses would re-render the whole shell to move one number.
 * Subscribing here confines the repaint to this subtree.
 *
 * Nothing renders while the basket is empty — that is
 * {@link SelectionSummaryButton}'s rule, not this module's, and it is stated
 * there. There is no loading state to represent: the basket lives in memory, so
 * it is never "not yet read" (see {@link module:sidepanel/selection/selectionStore}).
 */
import React from 'react';
import SelectionSummaryButton from '../components/shared/SelectionSummaryButton';
import { useSelection } from './useSelection';

/** Props for {@link SelectionSummary}. */
export interface SelectionSummaryProps {
  /** Open the surface that reviews and prunes the basket. */
  onOpen: () => void;
}

/**
 * Report what is in the selection basket, and offer the way into managing it.
 *
 * @param props - See {@link SelectionSummaryProps}.
 */
const SelectionSummary: React.FC<SelectionSummaryProps> = ({ onOpen }) => {
  const { total, counts } = useSelection();
  return <SelectionSummaryButton total={total} counts={counts} onOpen={onOpen} />;
};

export default SelectionSummary;
