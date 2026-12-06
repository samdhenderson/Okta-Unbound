/**
 * @module sidepanel/components/rules/builder/sentence/OtherRows
 * @description The sentence rows that are not a condition, a membership or a group.
 *
 * @remarks
 * - A function row is any other boolean function, shown as its label then its labelled
 *   arguments.
 * - A value row is a value standing where a condition goes (`user.isContractor`).
 * - A kept row is text Visual does not model. It sits on a dashed white tile, in mono, with
 *   "Kept as written." and why, and **Edit in Text**.
 * - A folded group is a group nested past the indent limit, shown as one dashed tile
 *   ("any of 3 conditions · title is “VP”, …") with **Open**.
 */
import React from 'react';
import { TextLink } from '../../../shared';
import type { Placed } from '../../../../../shared/rules/builder/sentence/editKit';
import { foldSummary } from '../../../../../shared/rules/builder/sentence/fold';
import type {
  SentenceFunction,
  SentenceGroup,
  SentenceKept,
  SentenceValueRow,
} from '../../../../../shared/rules/builder/sentence/types';
import { FUNCTION_LABEL } from '../expression/expressionCopy';
import FunctionArguments from './FunctionArguments';
import { rowText } from './sentenceCopy';
import { useSentence } from './sentenceContext';
import { FOLD_TEXT, KEPT_REASON_TEXT, KEPT_TEXT, SENTENCE_TEXT } from './sentenceLabels';
import RowTile from './RowTile';
import { useRowPanel } from './useRowPanel';
import ValueTokens from './ValueTokens';

/**
 * Any other boolean function as a row.
 *
 * @param props - The row, with its group.
 */
export const FunctionRow: React.FC<{ placed: Placed & { readonly item: SentenceFunction } }> = ({
  placed,
}) => {
  const control = useRowPanel();
  const { call } = placed.item;
  return (
    <RowTile placed={placed} control={control}>
      <span className="text-sm font-medium text-neutral-900" title={call.callee}>
        {FUNCTION_LABEL[call.name]}
      </span>
      <FunctionArguments call={call} row={placed.item.path} control={control} />
    </RowTile>
  );
};

/**
 * A value standing as a condition.
 *
 * @param props - The row, with its group.
 */
export const ValueRow: React.FC<{ placed: Placed & { readonly item: SentenceValueRow } }> = ({
  placed,
}) => {
  const control = useRowPanel();
  return (
    <RowTile placed={placed} control={control}>
      <ValueTokens
        value={placed.item.value}
        row={placed.item.path}
        place={{ role: 'subject', want: 'boolean', combinable: false }}
        label={SENTENCE_TEXT.value}
        control={control}
      />
    </RowTile>
  );
};

/**
 * Text kept as written.
 *
 * @param props - The row, with its group.
 */
export const KeptRow: React.FC<{ placed: Placed & { readonly item: SentenceKept } }> = ({
  placed,
}) => {
  const { editing } = useSentence();
  const control = useRowPanel();
  const { span, reason } = placed.item;
  return (
    <RowTile
      placed={placed}
      variant="kept"
      control={control}
      below={
        <p className="text-xs text-neutral-600">
          {`${KEPT_TEXT.lead} ${KEPT_REASON_TEXT[reason]} `}
          <TextLink size="sm" onClick={() => editing.editAsText(span)}>
            {KEPT_TEXT.editInText}
          </TextLink>
        </p>
      }
    >
      <code className="min-w-0 font-mono text-xs break-all text-neutral-900">
        {editing.source.slice(span[0], span[1])}
      </code>
    </RowTile>
  );
};

/**
 * A group past the indent limit, folded to one tile.
 *
 * @param props - The group, with its group.
 */
export const FoldedGroup: React.FC<{ placed: Placed & { readonly item: SentenceGroup } }> = ({
  placed,
}) => {
  const { openGroup } = useSentence();
  const control = useRowPanel();
  const fold = foldSummary(placed.item);
  const previews = [
    ...fold.previews.map((row) => rowText(row)),
    ...(fold.more ? [FOLD_TEXT.more(fold.more)] : []),
  ].join(', ');
  return (
    <RowTile placed={placed} variant="kept" control={control}>
      <span
        className="min-w-0 flex-1 truncate text-sm text-neutral-900"
        title={`${FOLD_TEXT.summary(fold.mode, fold.count)} · ${previews}`}
      >
        {FOLD_TEXT.summary(fold.mode, fold.count)}
        <span className="text-neutral-600">{` · ${previews}`}</span>
      </span>
      <TextLink
        size="sm"
        ariaLabel={FOLD_TEXT.openName(fold.mode, fold.count)}
        onClick={() => openGroup(placed.item.path)}
      >
        {FOLD_TEXT.open}
      </TextLink>
    </RowTile>
  );
};
