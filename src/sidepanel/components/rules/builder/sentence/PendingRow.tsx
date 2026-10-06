/**
 * @module sidepanel/components/rules/builder/sentence/PendingRow
 * @description A row started from the add picker's Tests (or "Group: none
 * of…") that has no subject yet: "[Choose an attribute] contains", with
 * "Choose what to test to finish this condition." under it and its subject
 * picker open.
 *
 * It is not in the text — Okta's expression language has no empty value to
 * write it with — so it lives in the editor (`useSentenceEditing`'s
 * `pending`). Picking a subject writes the condition; discarding it, or any
 * change to the text, drops it.
 */
import React, { useRef, useState } from 'react';
import { IconButton, Popover, TextLink, ValueChip } from '../../../shared';
import Icon from '../../../shared/Icon';
import { SURFACES } from '../../../../../shared/rules/dialect/catalog';
import { OPERATORS } from '../../../../../shared/rules/builder/sentence/operators';
import {
  writeCondition,
  type RightDraft,
} from '../../../../../shared/rules/builder/sentence/operatorWriters';
import { emptyOf } from '../../../../../shared/rules/builder/sentence/steps';
import type { DraftNode } from '../../../../../shared/rules/builder/tree/draft';
import { choiceMatches, choicePath, type AttributeChoice } from './attributeChoices';
import { subjectTypeFor } from './ConditionRow';
import { MODE_WORDS, OPERATOR_WORDS } from './sentenceCopy';
import { useSentence } from './sentenceContext';
import { ADD_TEXT, ROW_WARNING, SENTENCE_TEXT, VALUE_TEXT } from './sentenceLabels';
import type { PendingRow as Pending } from './useSentenceEditing';

/**
 * The condition a pending row writes once its subject is picked: the operator
 * over the attribute, an empty value of its type on the right, inside `!( )`
 * for a none-of group.
 *
 * @param pending - The pending row.
 * @param choice - The subject picked.
 * @param dialect - The surface's dialect.
 * @returns The draft, or `undefined` when the dialect has no writers.
 */
export function pendingDraft(
  pending: Pending,
  choice: AttributeChoice,
  dialect: (typeof SURFACES)[keyof typeof SURFACES]['dialect'],
): DraftNode | undefined {
  const takes = OPERATORS[pending.operator].takesRight;
  const empty = emptyOf(choice.type === 'list' ? 'text' : choice.type);
  const right: RightDraft = takes === 'none' ? undefined : takes === 'list' ? [empty] : empty;
  const subject = { kind: 'attribute', source: choice.source, path: choice.name } as const;
  const condition = writeCondition(dialect, pending.operator, subject, right);
  if (!condition) return undefined;
  return pending.negate ? { kind: 'not', operand: condition } : condition;
}

/** Props for {@link PendingRow}. */
interface PendingRowProps {
  /** The pending row. */
  pending: Pending;
}

/**
 * A row with no subject yet.
 *
 * @param props - See {@link PendingRowProps}.
 */
const PendingRow: React.FC<PendingRowProps> = ({ pending }) => {
  const { editing, actions, choices, offer } = useSentence();
  const chip = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState('');
  const want = subjectTypeFor(pending.operator);
  const q = query.trim().toLowerCase();
  const options = choices
    .filter(
      (c) => (want === 'unknown' || c.type === 'unknown' || c.type === want) && choiceMatches(c, q),
    )
    .map((choice) => ({
      id: `attr-${choicePath(choice)}`,
      label: choice.title ?? choice.name,
      meta: choicePath(choice),
      metaMono: true,
      onSelect: () => {
        const draft = pendingDraft(pending, choice, SURFACES[offer.surface].dialect);
        if (!draft) return;
        if (actions.addRow(pending.group, pending.index, draft)) editing.setPending(null);
      },
    }));
  return (
    <li className="flex min-w-0 flex-col gap-1 py-1">
      <div className="flex min-w-0 items-start gap-1.5 rounded-md bg-canvas p-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {pending.negate && <span className="text-sm text-neutral-600">{MODE_WORDS.none}</span>}
          <ValueChip
            ref={chip}
            variant="empty"
            label={VALUE_TEXT.chooseAttribute}
            expanded={open}
            hasPopup="dialog"
            onClick={() => setOpen((was) => !was)}
          />
          <span className="text-sm text-neutral-900">{OPERATOR_WORDS[pending.operator]}</span>
        </div>
        <IconButton
          label={SENTENCE_TEXT.discardPending}
          size="sm"
          variant="ghost"
          onClick={() => editing.setPending(null)}
        >
          <Icon type="close" size="sm" />
        </IconButton>
      </div>
      <p className="text-xs text-neutral-700">
        {ROW_WARNING.noSubject}{' '}
        <TextLink size="sm" onClick={() => setOpen(true)}>
          {ROW_WARNING.choose}
        </TextLink>
      </p>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        returnFocusTo={chip}
        label={VALUE_TEXT.subjectTitle}
        title={VALUE_TEXT.subjectTitle}
        search={{
          value: query,
          onChange: setQuery,
          label: VALUE_TEXT.subjectSearch,
          placeholder: VALUE_TEXT.subjectSearch,
        }}
        sections={[{ id: 'attributes', title: VALUE_TEXT.attributes, options }]}
        emptyText={ADD_TEXT.nothing(query.trim())}
      />
    </li>
  );
};

export default PendingRow;
