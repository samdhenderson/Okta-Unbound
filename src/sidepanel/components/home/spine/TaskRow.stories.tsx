import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import TaskRow from './TaskRow';
import type { TaskRowView } from './taskRegistry';

const ROW: TaskRowView = {
  id: 'sources',
  label: 'View group membership sources',
  detail: 'Rule, direct add or app.',
  action: { kind: 'navigate', intent: { type: 'user', id: '00uFAKE0000000000001' } },
  named: false,
};

const CHOOSER_ROW: TaskRowView = {
  id: 'members',
  label: 'View group members and sources',
  detail: 'And what put each one there.',
  action: {
    kind: 'choose',
    chooser: 'group',
    opens: 'group',
    to: (p) => ({ type: 'group', id: p.id }),
  },
  named: false,
};

/** One task in Home's list, framed in the container it is drawn for. */
const meta = {
  title: 'Components/App screens/Home/Spine/TaskRow',
  component: TaskRow,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'One task in Home’s list: a verb-led label over its second line, on a flush `ListRow`. ' +
          'A row that can act is a button with a chevron; with no Okta tab it is plain text. ' +
          'The first row of the generic list carries **Start here** on its label line; a row with the subject’s name never does.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="w-96 overflow-hidden rounded-md border border-neutral-200 bg-white">
        <Story />
      </div>
    ),
  ],
  args: { row: ROW, onPress: fn() },
} satisfies Meta<typeof TaskRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first row: a button, marked Start here. A press hands the row back. */
export const StartHere: Story = {
  args: { start: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole('button', { name: /View group membership sources/ });
    await expect(row).toHaveTextContent('Start here');
    await userEvent.click(row);
    await expect(args.onPress).toHaveBeenCalledWith(ROW);
  },
};

/** A row that opens a chooser says so, and says when its chooser is showing. */
export const OpensAChooser: Story = {
  args: { row: CHOOSER_ROW, expanded: true, controls: 'chooser-id' },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole('button', { name: /View group members/ });
    await expect(row).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(row).toHaveAttribute('aria-expanded', 'true');
  },
};

/** With no Okta tab the row is plain text: no control promises what cannot run. */
export const Plain: Story = {
  args: { onPress: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvas.getByText('View group membership sources')).toBeInTheDocument();
  },
};
