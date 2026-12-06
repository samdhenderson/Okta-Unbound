import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import HistoryFilterRow from './HistoryFilterRow';
import type { HistoryFilter } from './historyRuns';

/** The History tab's search field and its three filter pills. */
const meta = {
  title: 'Components/App screens/History/Audit Log/HistoryFilterRow',
  component: HistoryFilterRow,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Search over the names and ids each entry stores, and All / Undoable / Failed. Fully controlled; the filtering itself reads status and undoability, never row copy. At 360px the field takes its own line and the pills wrap beneath it.',
      },
    },
  },
  args: {
    query: '',
    onQueryChange: fn(),
    filter: 'all',
    onFilterChange: fn(),
  },
} satisfies Meta<typeof HistoryFilterRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At rest: All pressed. */
export const Default: Story = {};

/** Controlled round trip: pressing a pill reports its axis and shows it pressed. */
export const PickingAFilter: Story = {
  render: function Render(args) {
    const [filter, setFilter] = useState<HistoryFilter>('all');
    return (
      <HistoryFilterRow
        {...args}
        filter={filter}
        onFilterChange={(next) => {
          setFilter(next);
          args.onFilterChange(next);
        }}
      />
    );
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Undoable' }));
    await expect(args.onFilterChange).toHaveBeenCalledWith('undoable');
    await expect(canvas.getByRole('button', { name: 'Undoable' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};
