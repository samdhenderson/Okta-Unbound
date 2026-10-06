/**
 * @module sidepanel/components/rules/builder/sentence/SentenceRow
 * @description One row of a group, by kind: a condition, a membership, a
 * function, a value, text kept as written, or a group — which the editor root
 * renders (`SentenceContextValue.renderGroup`), so groups and rows never
 * import each other in a cycle.
 */
import React from 'react';
import type { Placed } from '../../../../../shared/rules/builder/sentence/editKit';
import ConditionRow from './ConditionRow';
import MembershipRow from './MembershipRow';
import { FunctionRow, KeptRow, ValueRow } from './OtherRows';
import { useSentence } from './sentenceContext';

/** Props for {@link SentenceRow}. */
interface SentenceRowProps {
  /** The row, with its group. */
  placed: Placed;
  /** Its depth: the root's rows are at 1. */
  depth: number;
}

/**
 * A row, by kind.
 *
 * @param props - See {@link SentenceRowProps}.
 */
const SentenceRow: React.FC<SentenceRowProps> = ({ placed, depth }) => {
  const { renderGroup } = useSentence();
  const { item } = placed;
  switch (item.kind) {
    case 'group':
      return <>{renderGroup({ ...placed, item }, depth)}</>;
    case 'condition':
      return <ConditionRow placed={{ ...placed, item }} />;
    case 'membership':
      return <MembershipRow placed={{ ...placed, item }} />;
    case 'function':
      return <FunctionRow placed={{ ...placed, item }} />;
    case 'value':
      return <ValueRow placed={{ ...placed, item }} />;
    case 'kept':
      return <KeptRow placed={{ ...placed, item }} />;
  }
};

export default SentenceRow;
