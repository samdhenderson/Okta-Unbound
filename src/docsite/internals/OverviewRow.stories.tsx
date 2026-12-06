import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import OverviewRow from './OverviewRow';
import { folderFixture } from './internalsFixture';

/** One module on a folder overview: name, first sentence, counts, and its glance table on expand. */
const meta = {
  title: 'Components/Docs site/Internals/OverviewRow',
  component: OverviewRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Controlled: the overview owns `open`. The row is a list item, so a story renders it inside a list.',
      },
    },
  },
  decorators: [
    (Story) => (
      <ul className="m-0 list-none p-0">
        <Story />
      </ul>
    ),
  ],
  args: { row: folderFixture.rows[0], open: false, showInternal: false, onToggle: fn() },
  argTypes: {
    row: { description: 'The module, with its counts and glance rows.' },
    open: { description: 'Whether the glance table is showing.' },
    showInternal: { description: 'Show private, protected and internal rows in the glance table.' },
  },
} satisfies Meta<typeof OverviewRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const Open: Story = { args: { open: true } };

export const OpenWithInternal: Story = { args: { open: true, showInternal: true } };
