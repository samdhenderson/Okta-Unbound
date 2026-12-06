/**
 * @module sidepanel/components/export/FilterConditionRow
 * @description One condition of the Export filter builder: attribute, comparison, value.
 *
 * @remarks
 * - The attribute and comparison pickers list only what the export declares: every
 *   comparison carries a doc citation in its descriptor, and a custom attribute comes from
 *   the org's profile schema.
 * - The value control follows the attribute's type: a list for an enum or boolean, a date
 *   picker for a date, a day count for the "days ago" comparisons, text otherwise.
 * - A row that cannot compile says why under its value, from a typed
 *   {@link ConditionIssue}.
 * - At 480px the three controls sit on one line; at 360px they stack, with the remove
 *   button beside the attribute.
 */
import React from 'react';
import { IconButton, Input, Select } from '../shared';
import Icon from '../shared/Icon';
import type { FilterField } from '../../export/types';
import type { ConditionIssue, FilterCondition } from '../../export/filter/compile';
import {
  OPERATOR_LABEL,
  builderOperatorsFor,
  isDayCount,
  type BuilderOperator,
} from '../../export/filter/operators';
import { ISSUE_COPY } from './exportCopy';

/** Props for {@link FilterConditionRow}. */
export interface FilterConditionRowProps {
  /** One-based position, for the accessible names. */
  position: number;
  /** The row. */
  condition: FilterCondition;
  /** The attributes on offer. */
  fields: readonly FilterField[];
  /** Why the row cannot compile, or `null`. */
  issue: ConditionIssue | null;
  /** Replace part of the row. */
  onChange: (patch: Partial<Omit<FilterCondition, 'id'>>) => void;
  /** Remove the row. */
  onRemove: () => void;
  /** Disable every control (no scope chosen yet). */
  disabled?: boolean;
}

/** The value a freshly picked attribute or operator starts with. */
function initialValue(field: FilterField | undefined, op: BuilderOperator): string {
  if (!field || isDayCount(op)) return '';
  return field.values?.[0]?.value ?? '';
}

/** One condition row. */
const FilterConditionRow: React.FC<FilterConditionRowProps> = ({
  position,
  condition,
  fields,
  issue,
  onChange,
  onRemove,
  disabled = false,
}) => {
  const field = fields.find((candidate) => candidate.path === condition.path);
  const operators = field ? builderOperatorsFor(field) : [];
  const errorText = issue ? ISSUE_COPY[issue] : undefined;

  const pickAttribute = (path: string) => {
    const next = fields.find((candidate) => candidate.path === path);
    const op = next ? (builderOperatorsFor(next)[0] ?? 'eq') : 'eq';
    onChange({ path, op, value: initialValue(next, op) });
  };

  const pickOperator = (value: string) => {
    const op = value as BuilderOperator;
    const keep = isDayCount(op) === isDayCount(condition.op);
    onChange({ op, value: keep ? condition.value : initialValue(field, op) });
  };

  const valueLabel = `Value, condition ${position}`;
  let valueControl: React.ReactNode;
  if (field?.values && !isDayCount(condition.op)) {
    valueControl = (
      <Select
        ariaLabel={valueLabel}
        value={condition.value}
        onChange={(value) => onChange({ value })}
        options={field.values.map((option) => ({ value: option.value, label: option.label }))}
        error={errorText}
        disabled={disabled}
      />
    );
  } else {
    const days = isDayCount(condition.op);
    // The comparison reads "more than" / "in the last"; the unit sits in the
    // value field, so the row reads as one phrase: more than [90] days ago.
    const unit = condition.op === 'olderThanDays' ? 'days ago' : 'days';
    valueControl = (
      <Input
        ariaLabel={days ? `${valueLabel}, in ${unit}` : valueLabel}
        type={days ? 'number' : field?.type === 'date' ? 'date' : 'text'}
        value={condition.value}
        onChange={(value) => onChange({ value })}
        placeholder={days ? '90' : 'value'}
        error={errorText}
        disabled={disabled}
        trailing={
          days ? (
            <span aria-hidden="true" className="text-xs text-neutral-600 whitespace-nowrap">
              {unit}
            </span>
          ) : undefined
        }
      />
    );
  }

  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 min-[420px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] items-start"
      data-testid="filter-condition"
    >
      <Select
        ariaLabel={`Attribute, condition ${position}`}
        value={condition.path}
        onChange={pickAttribute}
        options={fields.map((candidate) => ({ value: candidate.path, label: candidate.label }))}
        disabled={disabled}
      />
      <div className="row-start-1 col-start-2 min-[420px]:col-start-4">
        <IconButton
          label={`Remove condition ${position}`}
          onClick={onRemove}
          variant="danger"
          disabled={disabled}
        >
          <Icon type="close" size="sm" />
        </IconButton>
      </div>
      <div className="col-span-2 min-[420px]:col-span-1 min-[420px]:col-start-2 min-[420px]:row-start-1">
        <Select
          ariaLabel={`Comparison, condition ${position}`}
          value={condition.op}
          onChange={pickOperator}
          options={operators.map((op) => ({ value: op, label: OPERATOR_LABEL[op] }))}
          disabled={disabled}
        />
      </div>
      <div className="col-span-2 min-[420px]:col-span-1 min-[420px]:col-start-3 min-[420px]:row-start-1 min-w-0">
        {valueControl}
      </div>
    </div>
  );
};

export default FilterConditionRow;
