/**
 * @module sidepanel/components/rules/builder/sentence/FunctionArguments
 * @description A function call's arguments as labelled slots — "Text",
 * "Search for" — each a value's tokens, so a call nests to any depth. Shown
 * inline on a function row, and in a function chip's picker.
 */
import React from 'react';
import { sentenceTypeOf } from '../../../../../shared/rules/builder/sentence/steps';
import type { SentenceCall } from '../../../../../shared/rules/builder/sentence/types';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import { PARAM_LABEL } from '../expression/expressionCopy';
import { paramAt, paramsOf } from '../expression/expressionModel';
import { pathKey } from './treePaths';
import type { RowPanelControl } from './useRowPanel';
import ValueTokens from './ValueTokens';

/** Props for {@link FunctionArguments}. */
interface FunctionArgumentsProps {
  /** The call. */
  call: SentenceCall;
  /** The row it is in. */
  row: NodePath;
  /** The row's panel. */
  control: RowPanelControl;
}

/**
 * A call's labelled arguments.
 *
 * @param props - See {@link FunctionArgumentsProps}.
 */
const FunctionArguments: React.FC<FunctionArgumentsProps> = ({ call, row, control }) => {
  const params = paramsOf(call) ?? [];
  return (
    <>
      {call.args.map((arg, i) => {
        const param = paramAt(params, i);
        const label = param ? PARAM_LABEL[param.label] : `Argument ${i + 1}`;
        return (
          <span
            key={pathKey(arg.path)}
            className="inline-flex min-w-0 flex-wrap items-center gap-1.5"
          >
            <span className="text-xs text-neutral-600">{label}</span>
            <ValueTokens
              value={arg}
              row={row}
              place={{
                role: 'value',
                want: param ? sentenceTypeOf(param.type) : 'unknown',
                combinable: false,
              }}
              label={label}
              control={control}
            />
          </span>
        );
      })}
    </>
  );
};

export default FunctionArguments;
