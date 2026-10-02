/**
 * @module sidepanel/components/selection/run/ComposeField
 * @description One input a basket verb declared, rendered with the shared
 * controls in the run surface's `compose` stage.
 *
 * Split out of {@link module:sidepanel/components/selection/run/VerbRunner} so
 * the run surface stays one screen of stages; its rendering is pinned by the
 * `VerbRunner` compose stories.
 */
import React from 'react';
import { Input, ListRow, Select } from '../../shared';
import AttributeSpreadBar from '../../groups/detail/AttributeSpreadBar';
import BreakdownReport from '../../members/BreakdownReport';
import type { VerbField } from '../../../selection/verbs/types';

/**
 * No value is "active" in a run's spread: it states what is there, and nothing
 * in this surface filters against it. Hoisted so the empty set is one object
 * rather than one per render.
 */
const EMPTY_ACTIVE: Set<string> = new Set();

/** Props for {@link ComposeField}. */
export interface ComposeFieldProps {
  /** The input to render, as the verb declared it. */
  field: VerbField;
  /** The reader's answer so far. */
  value: string;
  /** Answer this field. */
  onChange: (value: string) => void;
}

/**
 * One declared input, rendered with the shared controls.
 *
 * Three shapes, decided by the field rather than by the verb: a picker whose
 * options carry a spread renders as rows, because a `<select>` can show a label
 * and nothing else and a spread inside one would be data the reader cannot see
 * while choosing; a plain fixed set renders as a `Select`; anything else is an
 * `Input`.
 *
 * A field's own {@link VerbField.distribution} renders above its control and is
 * **inert** — it states what the ticked entities hold now, which is the thing the
 * answer is being chosen against. It is deliberately not clickable-to-fill: the
 * `(none)` row stands for the absence of a value, so a set of rows where one of
 * them cannot be chosen would ship an affordance that does nothing
 * (`docs/claims.md`).
 *
 * @param props - See {@link ComposeFieldProps}.
 */
const ComposeField: React.FC<ComposeFieldProps> = ({ field, value, onChange }) => {
  const spread = field.distribution;

  if (field.options && field.optionLayout === 'list') {
    return (
      <div className="space-y-(--sp-inline)">
        <p className="text-sm font-medium text-neutral-800">{field.label}</p>
        {field.help && <p className="text-xs text-neutral-600">{field.help}</p>}
        {/* The list scrolls inside the dialog rather than with it, so the value
            control below stays in view while the reader looks down the
            attributes. Viewport-relative so a tall window shows more rows and a
            short one does not push the control off the bottom. */}
        <div
          role="radiogroup"
          aria-label={field.label}
          className="max-h-[min(22rem,45vh)] overflow-y-auto space-y-(--sp-inline) pr-0.5"
        >
          {field.options.map((option) => (
            <ListRow
              key={option.value}
              as="button"
              role="radio"
              ariaChecked={option.value === value}
              state={option.value === value ? 'selected' : 'default'}
              density="compact"
              onClick={() => onChange(option.value)}
            >
              <span className="flex items-baseline justify-between gap-(--sp-inline)">
                <span className="truncate text-sm text-neutral-900">{option.label}</span>
                {option.summary && (
                  <span className="shrink-0 text-xs text-neutral-600">{option.summary}</span>
                )}
              </span>
              {option.distribution && (
                <AttributeSpreadBar rows={option.distribution} className="mt-(--sp-inline)" />
              )}
            </ListRow>
          ))}
        </div>
      </div>
    );
  }

  if (field.options) {
    return (
      <div className="space-y-(--sp-inline)">
        {spread && <BreakdownReport rows={[...spread]} activeValues={EMPTY_ACTIVE} />}
        <Select
          label={field.label}
          value={value}
          onChange={onChange}
          options={[
            // The unanswered state is a real state, and it reads as one rather
            // than as a silently pre-picked first option.
            { value: '', label: 'Choose one' },
            ...field.options.map((option) => ({ value: option.value, label: option.label })),
          ]}
        />
        {field.help && <p className="text-xs text-neutral-600">{field.help}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-(--sp-inline)">
      {spread && <BreakdownReport rows={[...spread]} activeValues={EMPTY_ACTIVE} />}
      <Input
        label={field.label}
        value={value}
        onChange={onChange}
        placeholder={field.placeholder}
        hint={field.help}
        type={field.control === 'number' ? 'number' : 'text'}
      />
    </div>
  );
};

export default ComposeField;
