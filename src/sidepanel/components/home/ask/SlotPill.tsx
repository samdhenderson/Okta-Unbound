/**
 * @module sidepanel/components/home/ask/SlotPill
 * @description One hole in an Ask sentence: empty and dashed, or filled with a
 * kind-tinted monogram and the value's name.
 *
 * The pill is a positioned span carrying a {@link StretchedButton}, so the
 * value stays plain text and the control is a real button. Pressing it opens
 * the tray's picker on this slot; the pill reports that as `aria-expanded`.
 */
import React, { useId } from 'react';
import StretchedButton from '../../shared/StretchedButton';
import type { SlotKind, SlotValue } from '../../../ask/slots';
import { slotText } from '../../../ask/copy';

/** Monogram tints, per kind (the handoff's palette, in tokens). */
const KIND_TINT: Readonly<Record<SlotKind, string>> = {
  user: 'bg-success-light text-success-text rounded-full',
  group: 'bg-neutral-100 text-neutral-700 rounded-sm',
  app: 'bg-warning-light text-warning-text rounded-sm',
  attrPredicate: 'bg-primary-light text-primary-text rounded-sm',
};

/** What a screen reader hears the kind as. */
const KIND_NOUN: Readonly<Record<SlotKind, string>> = {
  user: 'user',
  group: 'group',
  app: 'app',
  attrPredicate: 'attribute',
};

/** Props for {@link SlotPill}. */
export interface SlotPillProps {
  /** What the slot holds. */
  kind: SlotKind;
  /** The empty slot's text. */
  placeholder: string;
  /** The filled value, if any. */
  value?: SlotValue;
  /** Whether the picker is open on this slot. */
  active: boolean;
  /** Id of the picker region this pill opens; named while that region is on screen. */
  pickerId: string;
  /** Locked while a run reads the sentence. */
  disabled?: boolean;
  /** Open the picker on this slot, or close it when already open. */
  onToggle: () => void;
}

/**
 * Render one slot.
 *
 * @param props - See {@link SlotPillProps}.
 */
const SlotPill: React.FC<SlotPillProps> = ({
  kind,
  placeholder,
  value,
  active,
  pickerId,
  disabled = false,
  onToggle,
}) => {
  const textId = useId();
  const text = value ? slotText(value) : placeholder;
  const label = value ? `Change ${KIND_NOUN[kind]}` : `Choose ${KIND_NOUN[kind]}`;

  const chrome = value
    ? active
      ? 'border border-primary bg-white'
      : 'border border-neutral-200 bg-white hover:border-neutral-300'
    : active
      ? 'border border-dashed border-primary bg-primary-light text-primary-text'
      : 'border border-dashed border-neutral-300 text-neutral-500 hover:border-neutral-500';

  return (
    <span
      className={`relative inline-flex items-center gap-1.5 max-w-full min-h-8 px-2 rounded-md transition-colors duration-(--dur-quick) ${chrome}`}
    >
      <StretchedButton
        label={label}
        describedBy={textId}
        onClick={onToggle}
        expanded={active}
        // Named only while open: the picker region exists only then.
        controls={active ? pickerId : undefined}
        disabled={disabled}
      />
      {value && (
        <span
          key={text}
          aria-hidden="true"
          className={`inline-flex items-center justify-center w-5 h-5 shrink-0 text-xs font-semibold animate-pop ${KIND_TINT[kind]}`}
        >
          {text.charAt(0).toUpperCase()}
        </span>
      )}
      <span id={textId} className="truncate">
        {text}
      </span>
      {active && !value && (
        <span aria-hidden="true" className="w-px h-4 bg-primary animate-caret" />
      )}
    </span>
  );
};

export default SlotPill;
