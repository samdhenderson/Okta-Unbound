import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import AttributePicker from './AttributePicker';

const meta = {
  title: 'Home/Ask/AttributePicker',
  component: AttributePicker,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The picker for a predicate slot: one of the org’s text attributes and a value the ' +
          'reader types. The slot is written only when they press Use; while the schema loads, ' +
          'or if it cannot be read, the picker says so.',
      },
    },
  },
  args: {
    id: 'picker',
    list: {
      status: 'ready',
      attributes: [
        { key: 'costCenter', label: 'Cost center' },
        { key: 'department', label: 'Department' },
      ],
    },
    current: undefined,
    onPick: fn(),
    onClear: fn(),
    onRetry: fn(),
  },
} satisfies Meta<typeof AttributePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Pick an attribute, type a value, press Use: the slot gets the trimmed value. */
export const Picking: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const use = canvas.getByRole('button', { name: 'Use' });
    await expect(use).toBeDisabled();
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: 'Attribute' }),
      'department',
    );
    await userEvent.type(canvas.getByRole('textbox', { name: 'Value' }), ' Engineering ');
    await userEvent.click(use);
    await expect(args.onPick).toHaveBeenCalledWith({
      attr: 'department',
      op: 'eq',
      value: 'Engineering',
    });
  },
};

/** Editing a filled slot starts from its value; Clear empties the slot and the fields. */
export const Editing: Story = {
  args: { current: { attr: 'department', op: 'eq', value: 'Sales' } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const value = canvas.getByRole('textbox', { name: 'Value' });
    await expect(value).toHaveValue('Sales');
    await userEvent.click(canvas.getByRole('button', { name: 'Clear attribute' }));
    await expect(args.onClear).toHaveBeenCalled();
    await expect(value).toHaveValue('');
    await expect(canvas.getByRole('combobox', { name: 'Attribute' })).toHaveValue('');
  },
};

/** The schema is still being read. */
export const Loading: Story = {
  args: { list: { status: 'loading' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(/Reading/);
  },
};

/** The schema could not be read: no list is offered, and the read can be tried again. */
export const SchemaUnread: Story = {
  args: { list: { status: 'failed' } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('combobox')).not.toBeInTheDocument();
    await expect(canvas.getByRole('alert')).toHaveTextContent(/couldn’t be read/);
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};

/** The org defines no text attribute: said so, not shown as an empty list. */
export const NoTextAttributes: Story = {
  args: { list: { status: 'ready', attributes: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(
      /defines no text attribute/,
    );
  },
};
