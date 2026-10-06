/**
 * @module sidepanel/components/rules/builder/sentence/ConditionRow
 * @description A comparison or test as a sentence: subject · operator · value
 * — "user.department [is ▾] Sales". The operator select offers the operators
 * that fit the subject's type and that the surface offers
 * (`offeredOperators`); "is one of" takes a list, "is set" none.
 */
import React from 'react';
import { Select } from '../../../shared';
import type { Placed } from '../../../../../shared/rules/builder/sentence/editKit';
import { offeredOperators } from '../../../../../shared/rules/builder/sentence/availability';
import { OPERATORS_BY_TYPE } from '../../../../../shared/rules/builder/sentence/operators';
import type {
  OperandType,
  OperatorId,
  SentenceCondition,
  SentenceType,
} from '../../../../../shared/rules/builder/sentence/types';
import { OPERATOR_WORDS } from './sentenceCopy';
import { useSentence } from './sentenceContext';
import { SENTENCE_TEXT } from './sentenceLabels';
import RowTile from './RowTile';
import { useRowPanel } from './useRowPanel';
import ValueTokens from './ValueTokens';
import { targetFor } from './valueTargets';

/** Props for {@link ConditionRow}. */
interface ConditionRowProps {
  /** The condition, with its group. */
  placed: Placed & { readonly item: SentenceCondition };
}

/**
 * The type a subject must have for an operator: the one type whose list holds
 * it, or `unknown` when several do (`is`, `is set`).
 *
 * @param operator - The operator.
 * @returns The type.
 */
export function subjectTypeFor(operator: OperatorId): SentenceType {
  const types = (Object.keys(OPERATORS_BY_TYPE) as OperandType[]).filter((type) =>
    OPERATORS_BY_TYPE[type].includes(operator),
  );
  return types.length === 1 ? types[0] : 'unknown';
}

/**
 * A condition row.
 *
 * @param props - See {@link ConditionRowProps}.
 */
const ConditionRow: React.FC<ConditionRowProps> = ({ placed }) => {
  const { item } = placed;
  const { actions, offer, choices } = useSentence();
  const control = useRowPanel();
  const offered = offeredOperators(item.type, offer);
  const operators = offered.includes(item.operator) ? offered : [item.operator, ...offered];
  const subjectPlace = {
    role: 'subject',
    want: subjectTypeFor(item.operator),
    combinable: false,
  } as const;
  const { right } = item;

  let rightTokens: React.ReactNode = null;
  if (Array.isArray(right)) {
    const [first] = right as readonly SentenceCondition['subject'][];
    rightTokens = first && (
      <ValueTokens
        value={{ kind: 'list', path: first.path.slice(0, -1), items: right }}
        row={item.path}
        place={{ role: 'value', want: 'list', combinable: false }}
        label={SENTENCE_TEXT.value}
        control={control}
      />
    );
  } else if (right) {
    rightTokens = (
      <ValueTokens
        value={right as SentenceCondition['subject']}
        row={item.path}
        place={{ role: 'value', want: item.type, combinable: true }}
        label={SENTENCE_TEXT.comparedWith}
        control={control}
      />
    );
  }

  return (
    <RowTile
      placed={placed}
      control={control}
      onChooseSubject={() =>
        control.open(
          { kind: 'value', target: targetFor(item.subject, subjectPlace, choices) },
          null,
        )
      }
    >
      <ValueTokens
        value={item.subject}
        row={item.path}
        place={subjectPlace}
        label={SENTENCE_TEXT.subject}
        control={control}
      />
      <span className="inline-block w-34 shrink-0">
        <Select
          size="sm"
          ariaLabel={SENTENCE_TEXT.operator}
          value={item.operator}
          options={operators.map((op) => ({ value: op, label: OPERATOR_WORDS[op] }))}
          onChange={(next) => actions.setOperator(item.path, next as OperatorId)}
        />
      </span>
      {rightTokens}
    </RowTile>
  );
};

export default ConditionRow;
