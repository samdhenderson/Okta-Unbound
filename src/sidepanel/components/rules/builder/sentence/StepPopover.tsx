/**
 * @module sidepanel/components/rules/builder/sentence/StepPopover
 * @description A function step's picker, below the row: titled with the step
 * and the function it writes ("Step: part after · String.substringAfter"),
 * its own arguments as fields (`setStepArg`), then "Apply this step earlier"
 * and "Remove this step".
 */
import React from 'react';
import { Popover } from '../../../shared';
import { STEPS } from '../../../../../shared/rules/builder/sentence/steps';
import { nodeAt } from '../../../../../shared/rules/builder/tree/navigate';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import { PARAM_LABEL } from '../expression/expressionCopy';
import LiteralField from './LiteralField';
import { STEP_LABEL } from './sentenceCopy';
import { useSentence } from './sentenceContext';
import { STEP_TEXT } from './sentenceLabels';
import { pathKey } from './treePaths';
import type { RowPanelControl } from './useRowPanel';
import { KeptChip } from './ValueChips';
import { stepAt } from './valueTargets';

/** Props for {@link StepPopover}. */
interface StepPopoverProps {
  /** The row the step is in. */
  row: NodePath;
  /** The step's node. */
  path: NodePath;
  /** The row's panel, which this is. */
  control: RowPanelControl;
}

/**
 * The step picker.
 *
 * @param props - See {@link StepPopoverProps}.
 */
const StepPopover: React.FC<StepPopoverProps> = ({ row, path, control }) => {
  const { actions, editing } = useSentence();
  const found = stepAt(editing.sentence, path);
  if (!found) return null;
  const { step, first } = found;
  const spec = STEPS[step.id];
  const fn = spec.fn === 'index' ? 'list[n]' : spec.fn;
  const title = STEP_TEXT.title(STEP_LABEL[step.id], fn);
  const fields = step.args.map((arg, i) => {
    const param = spec.params[i];
    const label = param ? PARAM_LABEL[param.label] : `${title} ${i + 1}`;
    const node = nodeAt(editing.tree, arg.path);
    return (
      <div
        key={pathKey(arg.path)}
        className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-600"
      >
        <span>{label}</span>
        {arg.kind === 'literal' && arg.value !== null ? (
          <LiteralField
            value={arg.value}
            label={label}
            onWrite={(value, keystroke) =>
              actions.setStepArg(row, step.path, i, { kind: 'literal', value }, keystroke)
            }
          />
        ) : (
          node && <KeptChip span={node.span} />
        )}
      </div>
    );
  });
  return (
    <Popover
      id={control.id}
      open
      onClose={control.close}
      returnFocusTo={control.trigger}
      label={title}
      title={title}
      header={
        fields.length ? <div className="flex flex-col gap-1.5 px-1">{fields}</div> : undefined
      }
      sections={[
        {
          id: 'step',
          options: [
            {
              id: 'earlier',
              label: STEP_TEXT.earlier,
              ...(first ? { disabledReason: STEP_TEXT.earlierReason } : {}),
              onSelect: () => actions.moveStepEarlier(row, step.path),
            },
            {
              id: 'remove',
              label: STEP_TEXT.remove,
              onSelect: () => actions.removeStep(row, step.path),
            },
          ],
        },
      ]}
    />
  );
};

export default StepPopover;
