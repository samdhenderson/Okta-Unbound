import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import BreakdownDetailsModal from './BreakdownDetailsModal';
import { NONE_VALUE, OTHER_VALUE } from './memberAnalytics';
import type { BreakdownRow } from './memberAnalytics';

const sampleRows: BreakdownRow[] = [
  { value: 'Engineering', label: 'Engineering', count: 420, pct: 42 },
  { value: 'Sales', label: 'Sales', count: 210, pct: 21 },
  { value: 'Marketing', label: 'Marketing', count: 150, pct: 15 },
  { value: 'Support', label: 'Support', count: 90, pct: 9 },
  { value: NONE_VALUE, label: '(none)', count: 60, pct: 6 },
  { value: OTHER_VALUE, label: 'Other (3 values)', count: 60, pct: 6 },
];

/** Modal showing the full value distribution for one composition dimension. */
const meta = {
  title: 'Components/App screens/Members/BreakdownDetailsModal',
  component: BreakdownDetailsModal,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Every value for one composition dimension — including those the summary folded ' +
          'into "Other" — as a scrollable `BreakdownReport`, with a "Copy all" of the real ' +
          'value labels. Each row toggles a member-list filter, and the modal renders nothing ' +
          'while closed.',
      },
    },
  },
  argTypes: {
    isOpen: { description: 'Whether the modal is open.' },
    onClose: { description: 'Close the modal.' },
    title: { description: "Modal heading (usually the dimension's display title)." },
    rows: { description: 'The complete (un-aggregated) value distribution for the dimension.' },
    activeValues: {
      description: 'Canonical values currently active as filters, for row highlighting.',
    },
    onRowClick: { description: 'Toggle a value as a member-list filter.' },
  },
  args: {
    isOpen: true,
    onClose: fn(),
    title: 'Department',
    rows: sampleRows,
    activeValues: new Set<string>(),
    onRowClick: fn(),
  },
} satisfies Meta<typeof BreakdownDetailsModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Full value distribution for a dimension, with a "Copy all" affordance. */
export const Default: Story = {
  play: async ({ args }) => {
    const dialog = within(await within(document.body).findByRole('dialog'));

    await userEvent.click(dialog.getByRole('button', { name: /Sales/ }));
    await expect(args.onRowClick).toHaveBeenCalledWith(sampleRows[1]);

    await userEvent.keyboard('{Escape}');
    await expect(args.onClose).toHaveBeenCalled();
  },
};

/** One value is currently active as a member-list filter. */
export const WithActiveFilter: Story = {
  args: { activeValues: new Set(['Sales']) },
  play: async () => {
    const dialog = within(await within(document.body).findByRole('dialog'));
    await expect(dialog.getByRole('button', { name: /Sales/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};

/** No values at all — the copy button disables itself. */
export const Empty: Story = {
  args: { rows: [], title: 'Cost center' },
};

/** Closed state renders nothing. */
export const Closed: Story = {
  args: { isOpen: false },
  play: async () => {
    await expect(within(document.body).queryByRole('dialog')).toBeNull();
  },
};
