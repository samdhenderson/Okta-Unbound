import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import SymbolIndex from './SymbolIndex';
import { indexFixture } from './internalsFixture';

/** Every exported symbol in Internals, A to Z, labelled by kind, with a filter. */
const meta = {
  title: 'Components/Docs site/Internals/SymbolIndex',
  component: SymbolIndex,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Rows arrive sorted by name. The filter matches a symbol name or its module path; letters with no match are dimmed in the strip.',
      },
    },
  },
  argTypes: {
    data: { description: 'The index rows, sorted by name.' },
  },
} satisfies Meta<typeof SymbolIndex>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { data: indexFixture } };

export const FilterNarrows: Story = {
  args: { data: indexFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const total = indexFixture.length;
    expect(canvas.getByText(`Showing ${total} of ${total}`)).toBeInTheDocument();

    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter symbols' }), 'ActivityPage');

    expect(await canvas.findByText(`Showing 1 of ${total}`)).toBeInTheDocument();
    expect(canvas.getByRole('link', { name: 'ActivityPage' })).toBeInTheDocument();
    expect(canvas.queryByRole('link', { name: 'ActivityReadEnd' })).not.toBeInTheDocument();
  },
};

export const NoMatch: Story = {
  args: { data: indexFixture },
  parameters: {
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter symbols' }), 'xyzzy');

    expect(await canvas.findByText('No symbol matches')).toBeInTheDocument();
  },
};
