import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ReactElement } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import Icon from '../shared/Icon';
import IconButton from './IconButton';
import Input from './Input';
import LoadingSpinner from './LoadingSpinner';

/** Controlled single-line text field with label, hint, error, size scale, and in-field adornments. */
const meta = {
  title: 'Components/Design system/Input',
  component: Input,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Controlled single-line text field with optional label, hint, size scale, leading/trailing adornments and error state. `onChange` receives the string value, not the event; when `error` is set the field turns red and the message replaces the hint. For multi-line use `Textarea`; for choices use `Select`.\n\n' +
          'Three sizes (`sm` ≈ 30px, `md` ≈ 38px, `lg` ≈ 46px) and two in-field slots — `icon` and `trailing` — which reserve their padding automatically. A `trailing` node is inert by default; set `trailingInteractive` when it holds a control.',
      },
    },
  },
  argTypes: {
    value: { description: 'Controlled value.' },
    onChange: { description: 'Called with the new string value on each change.' },
    placeholder: { description: 'Placeholder text shown when empty.' },
    type: { description: 'Native input type. Defaults to `text`.' },
    disabled: { description: 'Disables the field.' },
    error: { description: 'Error message; when set, applies danger styling and hides `hint`.' },
    label: { description: 'Optional field label rendered above the input.' },
    ariaLabel: {
      description:
        'Accessible name for a field that renders no visible `label`. A `label` is enough on its own — it renders a `<label htmlFor>` bound to the input — so reach for `ariaLabel` only in its absence; supplying both makes `aria-label` win and the spoken name can drift from the text on screen.',
    },
    hint: { description: 'Helper text below the input, shown only when there is no `error`.' },
    fullWidth: { description: 'Stretch to fill the container width. Defaults to `true`.' },
    size: {
      description:
        'Field height/type scale (`sm` ≈ 30px, `md` ≈ 38px, `lg` ≈ 46px). Defaults to `md`.',
    },
    icon: {
      description:
        'Optional leading icon rendered inside the field; left padding is reserved automatically.',
    },
    trailing: {
      description:
        'Optional node rendered inside the field at its trailing edge (clear button, spinner). Right padding is reserved automatically and scales with `size`.',
    },
    trailingInteractive: {
      description:
        'Set when `trailing` holds something the user clicks. By default the slot is `pointer-events-none` so a decorative adornment cannot swallow clicks aimed at the field.',
    },
    className: { description: 'Extra classes merged onto the outer container.' },
    autoFocus: { description: 'Focus the input on mount.' },
    onKeyDown: {
      description: 'Key handler on the input (e.g. Enter to submit, Escape to cancel).',
    },
  },
  args: {
    value: '',
    onChange: fn(),
    placeholder: 'Enter text…',
  },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Empty input, no label. */
export const Default: Story = {};

/** With a text value. */
export const WithValue: Story = {
  args: { value: 'Sample text' },
};

/**
 * With label — and `label` alone is the whole naming contract.
 *
 * The rendered `<label>` is `for`-associated with the input, so the visible text
 * *is* the accessible name and `getByLabelText` finds the control. No
 * `ariaLabel` here on purpose: an axe sweep passes on either route, so only a
 * label-text query can tell a real association from a duplicated `aria-label`
 * papering over a missing one.
 */
export const WithLabel: Story = {
  args: { label: 'Username' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Username')).toBe(
      canvas.getByRole('textbox', { name: 'Username' }),
    );
  },
};

/** With label and hint text. */
export const WithHint: Story = {
  args: { label: 'Email address', hint: 'Use your company email' },
};

/** With error message (replaces hint). */
export const ErrorState: Story = {
  args: {
    label: 'Email address',
    value: 'invalid',
    error: 'Invalid email format',
  },
};

/** Disabled state. */
export const Disabled: Story = {
  args: {
    label: 'Locked field',
    value: 'Cannot edit',
    disabled: true,
  },
};

/** With leading icon. */
export const WithIcon: Story = {
  args: {
    label: 'Search groups',
    placeholder: 'Type to search…',
    icon: <Icon type="search" size="sm" />,
  },
};

/** Email type with label and hint. */
export const EmailType: Story = {
  args: {
    type: 'email',
    label: 'Email',
    placeholder: 'name@company.com',
    hint: 'We will never share your email',
  },
};

/** Password type with label. */
export const PasswordType: Story = {
  args: {
    type: 'password',
    label: 'Password',
    placeholder: '••••••••',
  },
};

/** Search type with icon. */
export const SearchType: Story = {
  args: {
    type: 'search',
    label: 'Search',
    placeholder: 'Find users…',
    icon: <Icon type="search" size="sm" />,
  },
};

/** Date type: the browser's own date picker; the value is `YYYY-MM-DD`. */
export const DateType: Story = {
  args: {
    type: 'date',
    label: 'Created before',
    value: '2026-08-27',
  },
};

/** Not full width. */
export const NotFullWidth: Story = {
  args: {
    label: 'City',
    placeholder: 'Type…',
    fullWidth: false,
  },
};

/** The three size steps stacked, each with the leading icon so the reserved padding is visible. */
export const Sizes: Story = {
  render: (args) => (
    <div className="flex w-80 flex-col gap-3">
      <Input {...args} size="sm" ariaLabel="Small field" placeholder="sm — 30px" />
      <Input {...args} size="md" ariaLabel="Medium field" placeholder="md — 38px (default)" />
      <Input {...args} size="lg" ariaLabel="Large field" placeholder="lg — 46px" />
    </div>
  ),
  args: { icon: <Icon type="search" size="sm" /> },
};

/** The taller field a search bar uses as the primary control of a view. */
export const Large: Story = {
  args: {
    size: 'lg',
    label: 'Search users',
    placeholder: 'Search by email, name, or login…',
    icon: <Icon type="search" size="sm" />,
  },
};

/** Compact field for a dense toolbar row; lines up with `Button size="sm"`. */
export const Small: Story = {
  args: {
    size: 'sm',
    label: 'Filter',
    placeholder: 'Filter rows…',
  },
};

/** Trailing slot holding a clear button — needs `trailingInteractive` to be clickable. */
export const WithTrailing: Story = {
  args: {
    label: 'Search groups',
    value: 'engineering',
    trailingInteractive: true,
    trailing: (
      <IconButton label="Clear search" variant="ghost" size="sm" onClick={fn()}>
        <Icon type="close" size="sm" />
      </IconButton>
    ),
  },
};

/** Both slots at once: leading glyph plus a trailing clear button. */
export const WithIconAndTrailing: Story = {
  args: {
    size: 'lg',
    label: 'Search users',
    value: 'a-very-long-query-that-would-otherwise-run-under-the-clear-button@example.com',
    icon: <Icon type="search" size="sm" />,
    trailingInteractive: true,
    trailing: (
      <IconButton label="Clear search" variant="ghost" size="sm" onClick={fn()}>
        <Icon type="close" size="sm" />
      </IconButton>
    ),
  },
};

/**
 * `type="search"` with a custom trailing clear button. The field suppresses
 * the browser's own WebKit cancel-button (`::-webkit-search-cancel-button`)
 * so only this one clear affordance renders — without the suppression,
 * Chrome would paint its native × next to this one.
 */
export const SearchWithClear: Story = {
  args: {
    type: 'search',
    label: 'Search groups',
    value: 'engineering',
    icon: <Icon type="search" size="sm" />,
    trailingInteractive: true,
    trailing: (
      <IconButton label="Clear search" variant="ghost" size="sm" onClick={fn()}>
        <Icon type="close" size="sm" />
      </IconButton>
    ),
  },
};

/** Search in flight: a decorative trailing spinner, left inert so clicks reach the field. */
export const Searching: Story = {
  args: {
    size: 'lg',
    label: 'Search users',
    value: 'ada',
    icon: <Icon type="search" size="sm" />,
    trailing: <LoadingSpinner size="sm" />,
  },
};

/** A harness that owns the value, so the field responds to real typing. */
const InputHarness = (): ReactElement => {
  const [value, setValue] = useState('');
  return (
    <Input
      ariaLabel="Search groups"
      value={value}
      onChange={setValue}
      placeholder="Type to search…"
      icon={<Icon type="search" size="sm" />}
      trailingInteractive={value !== ''}
      trailing={
        value ? (
          <IconButton label="Clear search" variant="ghost" size="sm" onClick={() => setValue('')}>
            <Icon type="close" size="sm" />
          </IconButton>
        ) : undefined
      }
    />
  );
};

/** Typing updates the controlled value, and the trailing clear button empties it. */
export const Typing: Story = {
  render: () => <InputHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('textbox', { name: 'Search groups' });

    await userEvent.type(field, 'engineering');
    await expect(field).toHaveValue('engineering');

    await userEvent.click(canvas.getByRole('button', { name: 'Clear search' }));
    await expect(field).toHaveValue('');
  },
};

/** Error state at a non-default size. */
export const ErrorStateLarge: Story = {
  args: {
    size: 'lg',
    label: 'Email address',
    value: 'invalid',
    error: 'Invalid email format',
    icon: <Icon type="search" size="sm" />,
  },
};

/**
 * Combobox mode: the field owns a listbox the consumer renders beneath it, and
 * points at the active option rather than focusing it — so the caret, and the
 * text selection the suggestions are derived from, survive every arrow press.
 *
 * The listbox here is a stub. `Input` never renders one; its position, height
 * and contents are the consumer's call.
 */
export const Combobox: Story = {
  render: () => (
    <div>
      <Input
        value="/api/v1/gr"
        onChange={fn()}
        ariaLabel="API path"
        combobox={{
          expanded: true,
          listboxId: 'story-listbox',
          activeOptionId: 'story-option-1',
        }}
      />
      <ul
        id="story-listbox"
        role="listbox"
        aria-label="Endpoint suggestions"
        className="mt-1 rounded-md border border-neutral-200 bg-white py-1 text-sm"
      >
        <li role="presentation" className="px-3 py-1 text-xs tracking-wide text-neutral-500">
          GROUPS
        </li>
        <li
          id="story-option-1"
          role="option"
          aria-selected="true"
          className="bg-neutral-100 px-3 py-1.5 font-mono text-neutral-900"
        >
          /api/v1/groups
        </li>
        <li
          id="story-option-2"
          role="option"
          aria-selected="false"
          className="px-3 py-1.5 font-mono text-neutral-900"
        >
          /api/v1/groups/&#123;groupId&#125;/users
        </li>
      </ul>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'API path' });

    await expect(field).toHaveAttribute('aria-expanded', 'true');
    await expect(field).toHaveAttribute('aria-controls', 'story-listbox');
    await expect(field).toHaveAttribute('aria-activedescendant', 'story-option-1');
    // `aria-controls` must resolve, or the field expands into nothing.
    await expect(canvas.getByRole('listbox', { name: 'Endpoint suggestions' })).toBeInTheDocument();
  },
};

/** Collapsed: the same field with nothing to show. */
export const ComboboxClosed: Story = {
  args: {
    value: '/api/v1/groups',
    ariaLabel: 'API path',
    combobox: { expanded: false, listboxId: 'closed-listbox' },
  },
};
