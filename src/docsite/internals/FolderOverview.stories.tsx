import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import FolderOverview from './FolderOverview';
import { folderFixture } from './internalsFixture';

/** A folder's Internals overview: every module as a row, narrowed by a filter. */
const meta = {
  title: 'Components/Docs site/Internals/FolderOverview',
  component: FolderOverview,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The filter matches a module’s name, path, first sentence, or any declaration name. Each row expands to its At a glance table. The "Show private and internal members" choice is kept in localStorage.',
      },
    },
  },
  argTypes: {
    data: { description: 'The folder and its modules, from the generator.' },
  },
} satisfies Meta<typeof FolderOverview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { data: folderFixture } };

export const FilterNarrowsRows: Story = {
  args: { data: folderFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const total = folderFixture.rows.length;
    expect(canvas.getByText(`Showing ${total} of ${total}`)).toBeInTheDocument();

    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter modules' }), 'useCountUp');

    expect(await canvas.findByText(`Showing 1 of ${total}`)).toBeInTheDocument();
    expect(canvas.getByRole('link', { name: 'useCountUp' })).toBeInTheDocument();
    expect(canvas.queryByRole('link', { name: 'useRulesData' })).not.toBeInTheDocument();
  },
};

export const NoMatch: Story = {
  args: { data: folderFixture },
  parameters: {
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter modules' }), 'xyzzy');

    expect(await canvas.findByText('No module matches')).toBeInTheDocument();
  },
};
