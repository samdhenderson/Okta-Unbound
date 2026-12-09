/**
 * @module sidepanel/components/shared/ChoiceCard
 * @description One option in a small set of mutually exclusive choices, drawn as a card with a
 * radio dot, a label and an optional description.
 *
 * @remarks
 * - A toggle button reporting `aria-pressed`. The caller owns the set and keeps one card selected.
 * - A raw `<button>`: `Button` carries no `aria-pressed` and no two-line card shape.
 *
 * @see docs/components.md
 */
import React from 'react';

/** Props for {@link ChoiceCard}. */
export interface ChoiceCardProps {
  label: string;
  /** One truncating line under the label, such as an example of the choice. */
  description?: string;
  selected: boolean;
  onSelect: () => void;
}

const ChoiceCard: React.FC<ChoiceCardProps> = ({ label, description, selected, onSelect }) => (
  <button
    type="button"
    onClick={onSelect}
    aria-pressed={selected}
    className={`press flex items-start gap-2.5 rounded-md border p-2.5 text-left ${
      selected
        ? 'border-primary bg-primary-light'
        : 'border-neutral-200 bg-white hover:border-neutral-400'
    }`}
  >
    <span
      className={`mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border ${
        selected ? 'border-primary' : 'border-neutral-300'
      }`}
    >
      {selected && <span className="h-2 w-2 rounded-full bg-primary" />}
    </span>
    <span className="min-w-0">
      <span
        className={`block text-sm font-medium ${selected ? 'text-primary-text' : 'text-neutral-900'}`}
      >
        {label}
      </span>
      {description !== undefined && (
        <span className="block break-words text-xs text-neutral-600">{description}</span>
      )}
    </span>
  </button>
);

export default ChoiceCard;
