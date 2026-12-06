import type { Meta, StoryObj } from '@storybook/react-vite';
import PipelineMeter from './PipelineMeter';

/** Where an operation's requests are: spent, in flight, queued, or still only planned. */
const meta = {
  title: 'Components/App screens/Sidepanel/Operations/PipelineMeter',
  component: PipelineMeter,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The four-state pipeline bar used by the expanded activity bar. Segments run in pipeline order — **spent** → **in flight** → **queued** → **planned** — each a solid fill sized by its share of the declared total. The planned share renders identically whether the plan sized it exactly or estimated it.',
      },
    },
  },
  argTypes: {
    counts: { description: 'Requests in each pipeline state.' },
    label: { description: 'Accessible description — the meter is content, not decoration.' },
  },
} satisfies Meta<typeof PipelineMeter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing yet — an empty track, so a row that gains work does not change height. */
export const Empty: Story = {
  args: {
    counts: { spent: 0, active: 0, queued: 0, planned: 0 },
    label: 'No requests',
  },
};

/** An export part-way through a walk whose length is now known exactly. */
export const PartlySpent: Story = {
  args: {
    counts: { spent: 312, active: 4, queued: 26, planned: 470 },
    label: '312 spent, 4 in flight, 26 queued, 470 planned',
  },
};

/** Declared but not started: everything is still ahead. */
export const AllPlanned: Story = {
  args: {
    counts: { spent: 0, active: 0, queued: 0, planned: 812 },
    label: '812 planned',
  },
};

/** Finished — the whole track is spent budget. */
export const Complete: Story = {
  args: {
    counts: { spent: 812, active: 0, queued: 0, planned: 0 },
    label: '812 spent',
  },
};
