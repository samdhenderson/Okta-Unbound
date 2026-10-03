import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ComposeAttributeRow from './ComposeAttributeRow';
import { rankAttributes, type AttributeSummary } from '../../members/memberAnalytics';

const department: AttributeSummary = {
  key: 'department',
  label: 'Department',
  distinct: 9,
  populated: 38,
  total: 40,
  fillRate: 95,
  rows: [
    { value: 'Engineering', label: 'Engineering', count: 20, pct: 50 },
    { value: 'engineering', label: 'engineering', count: 6, pct: 15 },
    { value: '__other__', label: 'Other (7 values)', count: 12, pct: 30 },
    { value: '__none__', label: '(none)', count: 2, pct: 5 },
  ],
};

const [attribute] = rankAttributes([department], () => 0);

const meta = {
  title: 'Home/Ask/ComposeAttributeRow',
  component: ComposeAttributeRow,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <ul>
        <Story />
      </ul>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'One attribute in a Compose answer: its name and why it stands out. Its values split ' +
          'only once the reader opens it; the tail and blanks are stated, never offered as values.',
      },
    },
  },
  args: { attribute, open: false, onToggle: fn(), tapped: null, onTap: fn() },
} satisfies Meta<typeof ComposeAttributeRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closed: the reasons, and a control to open it. */
export const Closed: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/12 of 40 members hold a value outside/)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Values' }));
    await expect(args.onToggle).toHaveBeenCalled();
  },
};

/** Open with a value tapped: named values are toggles; the tail and blanks are lines. */
export const OpenWithTap: Story = {
  args: { open: true, tapped: { attr: 'department', op: 'eq', value: 'engineering' } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const values = within(canvas.getByRole('group'));
    await expect(values.getAllByRole('button')).toHaveLength(2);
    const pressed = values.getByRole('button', { pressed: true });
    await expect(pressed).toHaveTextContent('engineering');
    // Pressed again, the tap is taken back.
    await userEvent.click(pressed);
    await expect(args.onTap).toHaveBeenCalledWith(null);
    await expect(canvas.getByText('Blank in 2 of 40 members.')).toBeInTheDocument();
  },
};
