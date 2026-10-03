import type { Meta, StoryObj } from '@storybook/react-vite';
import RunningLine from './RunningLine';

const meta = {
  title: 'Home/Ask/RunningLine',
  component: RunningLine,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'What a run is reading, and how far it has got. A total is shown only when it was known ' +
          'before the walk; otherwise the line counts what has been read, never what remains.',
      },
    },
  },
  args: { progress: { step: 'user-apps', done: 2, total: 4 } },
} satisfies Meta<typeof RunningLine>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A known total. */
export const KnownTotal: Story = {};

/** A walk whose length is Okta’s to know. */
export const OpenEnded: Story = { args: { progress: { step: 'members', done: 600, total: null } } };

/** Before the first read reports. */
export const Starting: Story = { args: { progress: null } };
