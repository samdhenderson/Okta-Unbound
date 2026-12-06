/**
 * @module sidepanel/components/rules/builder/sentence/ValueChips
 * @description The chips in a sentence row's token run, each a `ValueChip` that opens its
 * picker below the row.
 *
 * @remarks
 * - The kinds are an attribute (warning tone when the schema does not have it), a function
 *   step, a function call with its arguments, an empty slot ("Choose an attribute"), and text
 *   kept as written, which opens in Text.
 *
 * @see docs/rule-builder.md
 */
import React, { useRef } from 'react';
import { ValueChip } from '../../../shared';
import type {
  SentenceCall,
  SentenceStep,
  SentenceValue,
} from '../../../../../shared/rules/builder/sentence/types';
import type { Span } from '../../../../../shared/rules/ruleParser';
import type { IslandReason } from '../../../../../shared/rules/builder/tree/types';
import { FUNCTION_LABEL } from '../expression/expressionCopy';
import { stepLabel } from './sentenceCopy';
import { useSentence } from './sentenceContext';
import { KEPT_REASON_TEXT, KEPT_TEXT, VALUE_TEXT } from './sentenceLabels';
import { samePath } from './treePaths';
import { useOpenOnRequest, type RowPanelControl } from './useRowPanel';
import type { ValueTarget } from './valueOptions';
import { attributeLabel } from './valueTargets';

/** Whether the row's open panel is a value picker on `path`. */
const valueOpenAt = (control: RowPanelControl, target: ValueTarget): boolean =>
  control.panel?.kind === 'value' && samePath(control.panel.target.value.path, target.value.path);

/** Props for a chip that opens a value picker. */
interface PickerChipProps {
  /** The picker it opens. */
  target: ValueTarget;
  /** The row's panel. */
  control: RowPanelControl;
}

/** A chip and the value picker it opens and closes. */
function usePickerChip({ target, control }: PickerChipProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const open = valueOpenAt(control, target);
  const show = () => control.open({ kind: 'value', target }, ref.current);
  useOpenOnRequest('value', target.value.path, show);
  return {
    ref,
    expanded: open,
    hasPopup: 'dialog' as const,
    controls: open ? control.id : undefined,
    onClick: () => (open ? control.close() : show()),
  };
}

/**
 * An attribute's chip.
 *
 * @param props - The attribute, and the picker it opens.
 */
export const AttributeChip: React.FC<
  PickerChipProps & { value: Extract<SentenceValue, { kind: 'attribute' }> }
> = ({ value, ...picker }) => {
  const chip = usePickerChip(picker);
  return (
    <ValueChip
      {...chip}
      variant="attribute"
      label={attributeLabel(value)}
      ariaLabel={VALUE_TEXT.changeAttribute(attributeLabel(value))}
      tone={value.standing === 'unknown' ? 'warning' : undefined}
    />
  );
};

/**
 * An empty slot's chip: "Choose an attribute" on a subject, else "Choose a value".
 *
 * @param props - The picker it opens.
 */
export const EmptyChip: React.FC<PickerChipProps> = (picker) => {
  const chip = usePickerChip(picker);
  const label =
    picker.target.role === 'subject' ? VALUE_TEXT.chooseAttribute : VALUE_TEXT.chooseValue;
  return <ValueChip {...chip} variant="empty" label={label} />;
};

/**
 * A function step's chip; it opens the step's picker.
 *
 * @param props - The step and the row's panel.
 */
export const StepChip: React.FC<{ step: SentenceStep; control: RowPanelControl }> = ({
  step,
  control,
}) => {
  const ref = useRef<HTMLButtonElement>(null);
  const open = control.panel?.kind === 'step' && samePath(control.panel.path, step.path);
  const show = () => control.open({ kind: 'step', path: step.path }, ref.current);
  useOpenOnRequest('step', step.path, show);
  return (
    <ValueChip
      ref={ref}
      variant="step"
      label={stepLabel(step)}
      expanded={open}
      hasPopup="dialog"
      controls={open ? control.id : undefined}
      onClick={() => (open ? control.close() : show())}
    />
  );
};

/**
 * A function call's chip; it opens the call's labelled arguments.
 *
 * @param props - The call and the row's panel.
 */
export const FunctionChip: React.FC<{ call: SentenceCall; control: RowPanelControl }> = ({
  call,
  control,
}) => {
  const ref = useRef<HTMLButtonElement>(null);
  const open = control.panel?.kind === 'function' && samePath(control.panel.path, call.path);
  return (
    <ValueChip
      ref={ref}
      variant="step"
      label={FUNCTION_LABEL[call.name]}
      title={call.callee}
      expanded={open}
      hasPopup="dialog"
      controls={open ? control.id : undefined}
      onClick={() =>
        open ? control.close() : control.open({ kind: 'function', path: call.path }, ref.current)
      }
    />
  );
};

/**
 * Text kept as written, as a chip that opens it in Text. With a `reason`, the
 * chip says why Visual keeps it as written, in its name and its tooltip.
 *
 * @param props - The text's span, and the reason it is kept, when known.
 */
export const KeptChip: React.FC<{ span: Span; reason?: IslandReason }> = ({ span, reason }) => {
  const { editing } = useSentence();
  const text = editing.source.slice(span[0], span[1]);
  const why = reason ? `${KEPT_TEXT.lead} ${KEPT_REASON_TEXT[reason]} ` : '';
  return (
    <ValueChip
      variant="raw"
      label={text}
      title={`${why}${VALUE_TEXT.editAsText}`}
      ariaLabel={`${text}. ${why}${VALUE_TEXT.editAsText}`}
      onClick={() => editing.editAsText(span)}
    />
  );
};
