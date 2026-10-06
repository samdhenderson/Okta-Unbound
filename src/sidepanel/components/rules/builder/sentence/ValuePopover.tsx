/**
 * @module sidepanel/components/rules/builder/sentence/ValuePopover
 * @description The value picker, opened below the row from a value's chip or
 * its ▾: use what was typed, an attribute that fits, a function step, Combine,
 * or Remove (`valueOptions`). Each choice is one lens intent.
 */
import React, { useState } from 'react';
import { Popover } from '../../../shared';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import { useSentence } from './sentenceContext';
import { VALUE_TEXT, ADD_TEXT } from './sentenceLabels';
import { valueSections, type ValueTarget } from './valueOptions';
import type { RowPanelControl } from './useRowPanel';

/** Props for {@link ValuePopover}. */
interface ValuePopoverProps {
  /** The row the value is in. */
  row: NodePath;
  /** The value. */
  target: ValueTarget;
  /** The row's panel, which this is. */
  control: RowPanelControl;
}

/**
 * The value picker.
 *
 * @param props - See {@link ValuePopoverProps}.
 */
const ValuePopover: React.FC<ValuePopoverProps> = ({ row, target, control }) => {
  const { actions, choices, offer } = useSentence();
  const [query, setQuery] = useState('');
  const path = target.value.path;
  const subject = target.role === 'subject';
  const sections = valueSections({
    query,
    target,
    choices,
    offer,
    handlers: {
      onText: (value) => actions.setValueKind(row, path, { kind: 'text', value }),
      onNumber: (value) => actions.setValueKind(row, path, { kind: 'number', value }),
      onAttribute: (choice) =>
        actions.setValueKind(row, path, {
          kind: 'attribute',
          source: choice.source,
          path: choice.name,
        }),
      onStep: (step) => actions.addStep(row, target.stepAt, step),
      onJoin: () => actions.setValueKind(row, path, { kind: 'joined' }),
      onFallback: () => actions.setValueKind(row, path, { kind: 'fallback' }),
      onRemove: (removal) =>
        removal.kind === 'part'
          ? actions.removePart(row, removal.joined, removal.index)
          : actions.removeFallback(row, removal.fallback),
    },
  });
  return (
    <Popover
      id={control.id}
      open
      onClose={control.close}
      returnFocusTo={control.trigger}
      label={subject ? VALUE_TEXT.subjectTitle : VALUE_TEXT.valueTitle}
      title={subject ? VALUE_TEXT.subjectTitle : VALUE_TEXT.valueTitle}
      search={{
        value: query,
        onChange: setQuery,
        label: subject ? VALUE_TEXT.subjectSearch : VALUE_TEXT.valueSearch,
        placeholder: subject ? VALUE_TEXT.subjectSearch : VALUE_TEXT.valueSearch,
      }}
      sections={sections}
      emptyText={query.trim() ? ADD_TEXT.nothing(query.trim()) : undefined}
    />
  );
};

export default ValuePopover;
