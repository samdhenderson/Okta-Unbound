/**
 * @module sidepanel/components/rules/builder/sentence/MappingRows
 * @description A profile mapping's value rows: **Use** (and, after a
 * condition, **Otherwise use**), each a 96px label column then the value's
 * tokens, separated by a top border. Not draggable and without a ⋯ menu: a
 * value row is not one of a group's rows.
 */
import React from 'react';
import type { SentenceValue } from '../../../../../shared/rules/builder/sentence/types';
import { MAPPING_ROW_LABEL } from './sentenceLabels';
import RowPanels from './RowPanels';
import { useRowPanel } from './useRowPanel';
import ValueTokens from './ValueTokens';

/** Props for {@link MappingRow}. */
interface MappingRowProps {
  /** Which row: **Use** or **Otherwise use**. */
  which: keyof typeof MAPPING_ROW_LABEL;
  /** The value. */
  value: SentenceValue;
}

/**
 * One value row.
 *
 * @param props - See {@link MappingRowProps}.
 */
export const MappingRow: React.FC<MappingRowProps> = ({ which, value }) => {
  const control = useRowPanel();
  const label = MAPPING_ROW_LABEL[which];
  return (
    <div className="flex min-w-0 flex-col gap-1 border-t border-neutral-200 py-2">
      <div className="grid min-w-0 grid-cols-[96px_minmax(0,1fr)] items-start gap-1.5">
        <span className="pt-1 text-sm text-neutral-600">{label}</span>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <ValueTokens
            value={value}
            row={value.path}
            place={{ role: 'value', want: 'unknown', combinable: true }}
            label={label}
            control={control}
          />
        </div>
      </div>
      <RowPanels row={value.path} control={control} />
    </div>
  );
};
