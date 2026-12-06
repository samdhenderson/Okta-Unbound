import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ReactElement } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import Select from './Select';
import Input from './Input';

/**
 * Controlled native select dropdown with label and error state.
 */
const meta = {
  title: 'Components/Design system/Select',
  component: Select,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Controlled native `<select>` dropdown built from an options array, with label and error state.\n\n' +
          '`onChange` receives the chosen option value (not the event). When `error` is set the control turns red and shows the message below. Prefer this over a hand-rolled `<select>`; for free text use `Input`.\n\n' +
          'The caret is the registry `chevron-down`, inset from the border, in place of the browser arrow. `size` uses `Input`’s scale, so a `Select` and an `Input` of the same size are the same height side by side.',
      },
    },
  },
  argTypes: {
    value: { description: 'Controlled selected value.' },
    onChange: { description: 'Called with the newly selected option value.' },
    options: { description: 'Options to render.' },
    label: { description: 'Optional label rendered above the control.' },
    ariaLabel: {
      description:
        'Accessible name for the control when no visible `label` is rendered (e.g. an inline selector).',
    },
    error: {
      description: 'Error message; when set, applies danger styling and shows the message below.',
    },
    disabled: { description: 'Disables the control.' },
    fullWidth: { description: 'Stretch to fill the container width. Defaults to `true`.' },
    size: {
      control: 'inline-radio',
      options: ['sm', 'md', 'lg'],
      description:
        "Control height, on `Input`'s scale (sm 30px, md 38px, lg 46px). Defaults to `md`.",
    },
    className: { description: 'Extra classes merged onto the outer container.' },
  },
  args: {
    value: 'ACTIVE',
    onChange: fn(),
    options: [
      { value: 'ACTIVE', label: 'Active' },
      { value: 'STAGED', label: 'Staged' },
      { value: 'PROVISIONED', label: 'Provisioned' },
      { value: 'SUSPENDED', label: 'Suspended' },
      { value: 'DEPROVISIONED', label: 'Deprovisioned' },
    ],
  },
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Default with no visible label (uses `ariaLabel` for an accessible name). */
export const Default: Story = {
  args: {
    ariaLabel: 'User status',
  },
};

/** With label. */
export const WithLabel: Story = {
  args: {
    label: 'User Status',
  },
};

/** With aria-label for accessibility (no visible label). */
export const WithAriaLabel: Story = {
  args: {
    ariaLabel: 'User status selector',
  },
};

/** With error message. */
export const ErrorState: Story = {
  args: {
    label: 'User Status',
    error: 'This field is required',
  },
};

/** Disabled state. */
export const Disabled: Story = {
  args: {
    label: 'User Status',
    disabled: true,
  },
};

/** Not full width. */
export const NotFullWidth: Story = {
  args: {
    label: 'Status',
    fullWidth: false,
  },
};

/** The three sizes, on `Input`'s scale. */
export const Sizes: Story = {
  render: (args) => (
    <div className="flex flex-col items-start gap-3">
      <Select {...args} size="sm" ariaLabel="Status, small" fullWidth={false} />
      <Select {...args} size="md" ariaLabel="Status, medium" fullWidth={false} />
      <Select {...args} size="lg" ariaLabel="Status, large" fullWidth={false} />
    </div>
  ),
};

/** A small `Select` beside a small `Input`: the same height, top and bottom edges aligned. */
export const BesideInput: Story = {
  render: (args) => (
    <div className="flex items-start gap-2">
      <Select {...args} size="sm" ariaLabel="Operator" fullWidth={false} />
      <Input size="sm" value="Sales" onChange={() => undefined} ariaLabel="Value" />
    </div>
  ),
};

/** Different selected value. */
export const Suspended: Story = {
  args: {
    label: 'User Status',
    value: 'SUSPENDED',
  },
};

/** A harness that owns the value, so the control actually changes when a person picks. */
const SelectHarness = (): ReactElement => {
  const [value, setValue] = useState('ACTIVE');
  return (
    <Select
      label="User Status"
      value={value}
      onChange={setValue}
      options={[
        { value: 'ACTIVE', label: 'Active' },
        { value: 'STAGED', label: 'Staged' },
        { value: 'SUSPENDED', label: 'Suspended' },
      ]}
    />
  );
};

/** Choosing an option reports its value, and the control shows the new selection. */
export const Choosing: Story = {
  render: () => <SelectHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const select = canvas.getByRole('combobox', { name: 'User Status' });
    await expect(select).toHaveValue('ACTIVE');

    await userEvent.selectOptions(select, 'SUSPENDED');
    await expect(select).toHaveValue('SUSPENDED');
  },
};
