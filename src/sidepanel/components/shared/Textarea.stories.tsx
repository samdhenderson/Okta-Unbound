import type { Meta, StoryObj } from '@storybook/react-vite';
import { useId, useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import Textarea from './Textarea';

/**
 * Controlled multi-line text field with label, hint, and error state; vertically resizable.
 */
const meta = {
  title: 'Components/Design system/Textarea',
  component: Textarea,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Controlled multi-line text field with label, hint, and error state; vertically ' +
          'resizable. The multi-line sibling of `Input`: `onChange` receives the string ' +
          'value, not the event, and when `error` is set the message replaces the hint. ' +
          'Prefer this over a raw `<textarea>`.',
      },
    },
  },
  argTypes: {
    value: { description: 'Controlled value.' },
    onChange: { description: 'Called with the new string value on each change.' },
    placeholder: { description: 'Placeholder text shown when empty.' },
    disabled: { description: 'Disables the field.' },
    error: { description: 'Error message; when set, applies danger styling and hides `hint`.' },
    label: { description: 'Optional label rendered above the field.' },
    hint: { description: 'Helper text below the field, shown only when there is no `error`.' },
    rows: { description: 'Visible row count. Defaults to `4`.' },
    fullWidth: { description: 'Stretch to fill the container width. Defaults to `true`.' },
    className: { description: 'Extra classes merged onto the outer container.' },
    mono: {
      description:
        'Monospace token, with spell-check, autocomplete, autocapitalise and autocorrect off — for code.',
    },
    spellCheck: { description: 'Native spell-check. Defaults to off when `mono`.' },
    ariaDescribedBy: {
      description: "Further describing element ids, appended after the field's own hint or error.",
    },
    combobox: { description: 'Combobox wiring (same contract as `Input`).' },
  },
  args: {
    value: '',
    onChange: fn(),
    placeholder: 'Enter text here...',
  },
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Default empty textarea. */
export const Default: Story = {};

export const WithLabel: Story = {
  args: {
    label: 'Notes',
    hint: 'Add any relevant notes here',
    placeholder: 'Type your notes...',
  },
};

export const ErrorState: Story = {
  args: {
    value: 'Some invalid input',
    label: 'Notes',
    error: 'This field contains invalid characters',
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    label: 'Notes',
    value: 'This field is disabled',
  },
};

/** A taller field via `rows`. */
export const LargeSize: Story = {
  args: {
    label: 'Description',
    rows: 8,
    placeholder: 'Enter a longer description...',
  },
};

export const ConstrainedWidth: Story = {
  args: {
    label: 'Comment',
    fullWidth: false,
    placeholder: 'Type a comment...',
  },
};

/** Live wrapper so the typing story owns its own value. */
const ControlledTextarea = () => {
  const [value, setValue] = useState('');
  return (
    <div className="w-[360px] space-y-2">
      <Textarea
        label="Notes"
        hint="Saved with the group"
        value={value}
        onChange={setValue}
        placeholder="Type your notes..."
      />
      <p className="text-xs text-neutral-600">{value.length} characters</p>
    </div>
  );
};

/** Typing into the field updates the value and the character count beneath it. */
export const Typing: Story = {
  render: () => <ControlledTextarea />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByLabelText('Notes');

    await userEvent.type(field, 'Owned by Platform');

    await expect(field).toHaveValue('Owned by Platform');
    await expect(canvas.getByText('17 characters')).toBeInTheDocument();
  },
};

/** Code mode: the field is set in the monospace token with the prose helpers off. */
export const Mono: Story = {
  args: {
    label: 'Match expression',
    mono: true,
    rows: 3,
    value: 'user.department == "Engineering" AND user.title != "Contractor"',
    hint: "Okta Expression Language, evaluated against each user's profile.",
  },
};

/** Live code field that reports the caret, the way a suggester reads it. */
const CodeField = () => {
  const [value, setValue] = useState('');
  const [caret, setCaret] = useState(0);
  const [lastKey, setLastKey] = useState<string | null>(null);
  return (
    <div className="w-[360px] space-y-2">
      <Textarea
        label="Match expression"
        mono
        rows={3}
        value={value}
        onChange={setValue}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={(e) => setLastKey(e.key)}
      />
      <p className="text-xs text-neutral-600">Caret at {caret}</p>
      {lastKey && <p className="text-xs text-neutral-600">Last key {lastKey}</p>}
    </div>
  );
};

/**
 * Typing into a `mono` field: the value lands verbatim, spell-check is off, and
 * `onSelect` / `onKeyDown` report the caret and the key a suggester would act on.
 */
export const MonoKeyboard: Story = {
  render: () => <CodeField />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByLabelText('Match expression');

    await expect(field).toHaveAttribute('spellcheck', 'false');
    await expect(field).toHaveAttribute('autocapitalize', 'off');

    await userEvent.type(field, 'user.email');
    await expect(field).toHaveValue('user.email');
    await expect(canvas.getByText('Caret at 10')).toBeInTheDocument();

    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    await expect(canvas.getByText('Caret at 8')).toBeInTheDocument();
    await expect(canvas.getByText('Last key ArrowLeft')).toBeInTheDocument();
  },
};

const SUGGESTIONS = ['user.email', 'user.department', 'user.title'];

/** A code field owning a suggestion listbox, with the active option pointed at. */
const ComboboxField = () => {
  const listboxId = useId();
  const [value, setValue] = useState('user.');
  const [active, setActive] = useState(0);
  return (
    <div className="w-[360px] space-y-1">
      <Textarea
        label="Match expression"
        mono
        rows={2}
        value={value}
        onChange={setValue}
        combobox={{ expanded: true, listboxId, activeOptionId: `${listboxId}-${active}` }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, SUGGESTIONS.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          }
        }}
      />
      <ul
        id={listboxId}
        role="listbox"
        aria-label="Attribute suggestions"
        className="rounded-md border border-neutral-200 bg-white text-sm"
      >
        {SUGGESTIONS.map((s, i) => (
          <li
            key={s}
            id={`${listboxId}-${i}`}
            role="option"
            aria-selected={i === active}
            className={`px-3 py-1 font-mono ${i === active ? 'bg-primary-light' : ''}`}
          >
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
};

/**
 * Combobox mode (the textbox autocomplete pattern, since a `<textarea>` takes
 * no role): arrow keys move `aria-activedescendant` through the listbox
 * while focus — and the caret — stay in the field.
 */
export const Combobox: Story = {
  render: () => <ComboboxField />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // A <textarea> keeps its textbox role; the list is named by `aria-controls`.
    const field = canvas.getByRole('textbox', { name: 'Match expression' });
    const listbox = canvas.getByRole('listbox', { name: 'Attribute suggestions' });
    await expect(field).toHaveAttribute('aria-controls', listbox.id);

    await userEvent.click(field);
    await userEvent.keyboard('{ArrowDown}');

    const second = canvas.getByRole('option', { name: 'user.department' });
    await expect(second).toHaveAttribute('aria-selected', 'true');
    await expect(field).toHaveAttribute('aria-activedescendant', second.id);
    await expect(field).toHaveFocus();
  },
};
