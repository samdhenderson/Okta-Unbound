/**
 * @module sidepanel/components/rules/builder/sentence/LiteralField
 * @description A literal edited in place, typed by the value it holds: text
 * in a field, a number in a field that writes only once it reads as a finite
 * number, and true or false in a select. A field is as wide as its value, 8 to
 * 26 characters, so a token row wraps rather than scrolls.
 *
 * Text and numbers write each keystroke (`keystroke: true`), which the host's
 * draft history folds into one undo entry; the select writes one edit. A value
 * the printer refuses (text holding both quote kinds) changes nothing, and the
 * refusal shows under the row (`useSentenceEditing`).
 *
 * `null` has no field: it is shown as written, and replaced through the value
 * picker.
 */
import React, { useState } from 'react';
import { Input, Select } from '../../../shared';

/** Props for {@link LiteralField}. */
interface LiteralFieldProps {
  /** The literal's value. **Untrusted.** */
  value: string | number | boolean | null;
  /** The field's accessible name. */
  label: string;
  /** Write a new value; `keystroke` is true for typing. */
  onWrite: (value: string | number | boolean, keystroke: boolean) => void;
}

const BOOLEAN_OPTIONS = [
  { value: 'true', label: 'true' },
  { value: 'false', label: 'false' },
];

/** A field's width by its content, 8 to 26 characters — static, so Tailwind sees each class. */
const WIDTH: readonly string[] = [
  'w-[8ch]',
  'w-[9ch]',
  'w-[10ch]',
  'w-[11ch]',
  'w-[12ch]',
  'w-[13ch]',
  'w-[14ch]',
  'w-[15ch]',
  'w-[16ch]',
  'w-[17ch]',
  'w-[18ch]',
  'w-[19ch]',
  'w-[20ch]',
  'w-[21ch]',
  'w-[22ch]',
  'w-[23ch]',
  'w-[24ch]',
  'w-[25ch]',
  'w-[26ch]',
];

/**
 * The width class for a field holding `text`: its length plus room for the caret.
 *
 * @param text - The field's text.
 * @returns A width class.
 */
export function fieldWidth(text: string): string {
  const chars = Array.from(text).length + 3;
  return WIDTH[Math.min(WIDTH.length - 1, Math.max(0, chars - 8))];
}

/** A number in a field: the text typed, and the value it last wrote. */
interface NumberDraft {
  readonly text: string;
  readonly wrote: number;
}

/** Whether a field's text reads as a finite number. */
function readNumber(text: string): number | undefined {
  if (text.trim() === '') return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

/** The number field: holds an unfinished entry (`-`, `1.`) without writing it. */
const NumberField: React.FC<{ value: number; label: string; onWrite: (n: number) => void }> = ({
  value,
  label,
  onWrite,
}) => {
  const [draft, setDraft] = useState<NumberDraft>({ text: String(value), wrote: value });
  // Text from elsewhere (undo, the text editor) replaces an entry that wrote something else.
  const shown = draft.wrote === value ? draft.text : String(value);
  return (
    <span className={`inline-block max-w-full min-w-0 ${fieldWidth(shown)}`}>
      <Input
        size="sm"
        ariaLabel={label}
        value={shown}
        onChange={(text) => {
          const read = readNumber(text);
          setDraft({ text, wrote: read ?? value });
          if (read !== undefined && read !== value) onWrite(read);
        }}
      />
    </span>
  );
};

/**
 * A literal, edited in place.
 *
 * @param props - See {@link LiteralFieldProps}.
 */
const LiteralField: React.FC<LiteralFieldProps> = ({ value, label, onWrite }) => {
  if (typeof value === 'string') {
    return (
      <span className={`inline-block max-w-full min-w-0 ${fieldWidth(value)}`}>
        <Input size="sm" ariaLabel={label} value={value} onChange={(next) => onWrite(next, true)} />
      </span>
    );
  }
  if (typeof value === 'number') {
    return <NumberField value={value} label={label} onWrite={(next) => onWrite(next, true)} />;
  }
  if (typeof value === 'boolean') {
    return (
      <Select
        ariaLabel={label}
        value={String(value)}
        options={BOOLEAN_OPTIONS}
        fullWidth={false}
        size="sm"
        onChange={(next) => onWrite(next === 'true', false)}
      />
    );
  }
  return (
    <code className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-900">
      null
    </code>
  );
};

export default LiteralField;
