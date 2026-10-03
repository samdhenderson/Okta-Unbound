/**
 * @module sidepanel/components/home/ask/HeldValuePicker
 * @description The predicate picker a concierge card narrows to one user —
 * "find users who share Joe Park's…".
 *
 * Each choice is an attribute the org can search on together with this user's
 * own value for it, read from their profile. The reader picks which; the value
 * is never typed or guessed. "Choose any attribute" drops the narrowing and
 * returns the ordinary picker.
 */
import React from 'react';
import Button from '../../shared/Button';
import type { AttrPredicate, EntityRef } from '../../../ask/slots';
import type { HeldValue, ScopedList } from '../../../hooks/useAskScope';

/** Props for {@link HeldValuePicker}. */
export interface HeldValuePickerProps {
  /** The region's id, which the active pill's `aria-controls` names. */
  id: string;
  /** The user whose values are offered. */
  user: EntityRef;
  /** Their searchable values. */
  values: ScopedList<HeldValue>;
  /** Fill the slot. */
  onPick: (predicate: AttrPredicate) => void;
  /** Read the user again after a failed read. */
  onRetry: () => void;
  /** Offer every attribute instead. */
  onUnscope: () => void;
}

/**
 * Render the picker.
 *
 * @param props - See {@link HeldValuePickerProps}.
 */
const HeldValuePicker: React.FC<HeldValuePickerProps> = ({
  id,
  user,
  values,
  onPick,
  onRetry,
  onUnscope,
}) => {
  let body: React.ReactNode;
  if (values.status === 'loading') {
    body = (
      <p role="status" className="text-xs text-neutral-600">
        Reading {user.name}’s profile…
      </p>
    );
  } else if (values.status === 'failed') {
    body = (
      <div className="space-y-2">
        <p role="alert" className="text-xs text-neutral-700">
          {user.name}’s profile couldn’t be read, so no value can be offered.
        </p>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  } else if (values.items.length === 0) {
    body = (
      <p role="status" className="text-xs text-neutral-600">
        {user.name} holds no value for any attribute that can be searched.
      </p>
    );
  } else {
    body = (
      <ul aria-label={`${user.name}’s values`} className="flex flex-wrap gap-1.5">
        {values.items.map(({ key, label, value }) => (
          <li key={key} className="max-w-full">
            <Button
              size="xs"
              variant="secondary"
              onClick={() => onPick({ attr: key, op: 'eq', value })}
            >
              <span className="text-neutral-500 font-normal">{label}</span>
              <span className="truncate">{value}</span>
            </Button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div
      id={id}
      role="group"
      aria-label={`Choose one of ${user.name}’s values`}
      className="space-y-2"
    >
      {body}
      <Button variant="link" size="xs" onClick={onUnscope}>
        Choose any attribute
      </Button>
    </div>
  );
};

export default HeldValuePicker;
