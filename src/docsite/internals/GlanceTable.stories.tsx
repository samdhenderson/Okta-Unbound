import type { Meta, StoryObj } from '@storybook/react-vite';
import GlanceTable from './GlanceTable';
import { moduleFixture } from './internalsFixture';

/** "At a glance": one row per declaration with its name, kind and first sentence. */
const meta = {
  title: 'Components/Docs site/Internals/GlanceTable',
  component: GlanceTable,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Each name links to its entry. With `showInternal` off the table lists exports only; a module with none says so.',
      },
    },
  },
  args: { rows: moduleFixture.entries ?? [], showInternal: false },
  argTypes: {
    rows: { description: 'One row per declaration.' },
    showInternal: { description: 'Show private, protected and internal rows.' },
  },
} satisfies Meta<typeof GlanceTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ExportsOnly: Story = {};

export const WithInternal: Story = { args: { showInternal: true } };

export const NothingExported: Story = {
  args: { rows: (moduleFixture.entries ?? []).filter((e) => e.visibility !== 'export') },
};
