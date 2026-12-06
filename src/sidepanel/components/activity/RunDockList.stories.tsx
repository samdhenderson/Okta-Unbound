import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import RunDockList from './RunDockList';

const meta = {
  title: 'Components/App screens/Sidepanel/Operations/RunDockList',
  component: RunDockList,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'One line per write out of its dialog. Running: name, progress, **Open**. Settled: ' +
          'name, how it ended — read off the outcome’s status code — **Open** and a dismiss. ' +
          'A settled run stays until it is opened or dismissed. At 360px the name truncates ' +
          'first and the controls never wrap away.',
      },
    },
  },
  args: {
    runs: [
      {
        id: 'run-1',
        label: 'Remove from groups',
        state: 'running',
        progress: 'Removing memberships (12/40)',
        outcome: null,
        threw: false,
        visible: false,
      },
      {
        id: 'run-2',
        label: 'Remove inactive members',
        state: 'settled',
        progress: '',
        outcome: { status: 'done', summary: 'Removed 12 memberships.' },
        threw: false,
        visible: false,
      },
    ],
    onOpen: fn(),
    onDismiss: fn(),
  },
} satisfies Meta<typeof RunDockList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One running in the background, one settled and unread. */
export const RunningAndSettled: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('button', { name: /^Open / })).toHaveLength(2);
    // Only the settled one can be dismissed: a running write is never hidden.
    await expect(canvas.getAllByRole('button', { name: /^Dismiss / })).toHaveLength(1);
  },
};

/** At the 360px floor the name truncates before Open does. */
export const NarrowPanel: Story = {
  decorators: [
    (Story) => (
      <div className="w-[360px] border border-neutral-200">
        <Story />
      </div>
    ),
  ],
};
