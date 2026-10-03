/**
 * @module sidepanel/components/home/ask/AttributePicker
 * @description The tray's picker for a predicate slot: one of the org's string
 * attributes, and the value the reader types for it.
 *
 * Nothing is chosen for the reader. The attribute list is the org's schema
 * (`ask/attributes`), the value is what they type, and the slot is written only
 * when they press Use. While the schema loads, or if it cannot be read, the
 * picker says so instead of offering a list it does not have.
 */
import React, { useState } from 'react';
import Button from '../../shared/Button';
import Input from '../../shared/Input';
import Select from '../../shared/Select';
import { MAX_SLOT_TEXT, valueProblem, type AttrPredicate } from '../../../ask/slots';
import type { AttributeList } from '../../../ask/attributes';

/** Props for {@link AttributePicker}. */
export interface AttributePickerProps {
  /** Id the slot pills' `aria-controls` names. */
  id: string;
  /** The org's attributes. */
  list: AttributeList;
  /** The slot's current value, to edit. */
  current: AttrPredicate | undefined;
  /** Write the slot. */
  onPick: (predicate: AttrPredicate) => void;
  /** Empty the slot. */
  onClear: () => void;
  /** Read the schema again after a failed read. */
  onRetry: () => void;
}

/**
 * Render the picker.
 *
 * @param props - See {@link AttributePickerProps}.
 */
const AttributePicker: React.FC<AttributePickerProps> = ({
  id,
  list,
  current,
  onPick,
  onClear,
  onRetry,
}) => {
  const [attr, setAttr] = useState(current?.attr ?? '');
  const [value, setValue] = useState(current?.value ?? '');

  if (list.status === 'loading') {
    return (
      <p id={id} role="status" className="text-sm text-neutral-700">
        Reading the org’s profile attributes…
      </p>
    );
  }
  if (list.status === 'failed') {
    return (
      <div id={id} className="space-y-2">
        <p role="alert" className="text-sm text-neutral-700">
          The org’s profile schema couldn’t be read, so no attribute can be offered.
        </p>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  if (list.attributes.length === 0) {
    return (
      <p id={id} role="status" className="text-sm text-neutral-700">
        The org’s profile schema defines no text attribute to search.
      </p>
    );
  }

  const typed = value.trim();
  const problem = valueProblem(typed);
  const valueError =
    problem === 'too-long'
      ? `Up to ${MAX_SLOT_TEXT} characters.`
      : problem === 'control-character'
        ? 'Only printable characters can be searched.'
        : undefined;
  const known = list.attributes.some((attribute) => attribute.key === attr);
  const use = () => {
    if (known && problem === null) onPick({ attr, op: 'eq', value: typed });
  };

  return (
    <form
      id={id}
      aria-label="Choose an attribute and a value"
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        use();
      }}
    >
      <Select
        ariaLabel="Attribute"
        value={attr}
        onChange={setAttr}
        options={[
          { value: '', label: 'Choose an attribute' },
          ...list.attributes.map(({ key, label }) => ({ value: key, label })),
        ]}
      />
      <Input
        value={value}
        onChange={setValue}
        size="sm"
        ariaLabel="Value"
        placeholder="Exact value"
        error={valueError}
      />
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={!known || problem !== null}>
          Use
        </Button>
        {current && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setAttr('');
              setValue('');
              onClear();
            }}
          >
            Clear attribute
          </Button>
        )}
      </div>
    </form>
  );
};

export default AttributePicker;
