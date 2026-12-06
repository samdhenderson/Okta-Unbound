import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import GlossaryPage from './GlossaryPage';
import { glossaryFixture } from './glossaryFixture';

/** The Glossary docs page: filter the terms, then follow an entry to the pages that explain or use it. */
const meta = {
  title: 'Components/Docs site/GlossaryPage',
  component: GlossaryPage,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Rendered from `.storybook/generated/glossary.json`. The filter matches a word first and a definition second; a category with nothing left is hidden.',
      },
    },
  },
  argTypes: {
    glossary: { description: 'The generated glossary.' },
  },
} satisfies Meta<typeof GlossaryPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { glossary: glossaryFixture } };

export const FilteredByWord: Story = {
  args: { glossary: glossaryFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const total = glossaryFixture.entries.length;
    await expect(canvas.getAllByRole('term')).toHaveLength(total);
    await expect(canvas.getByText(`Showing ${total} of ${total}`)).toBeInTheDocument();

    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter the glossary' }), 'okta');

    await expect(canvas.getAllByRole('term')).toHaveLength(2);
    await expect(canvas.getByText('System Log')).toBeInTheDocument();
    await expect(canvas.getByText(`Showing 2 of ${total}`)).toBeInTheDocument();
    await expect(
      canvas.queryByRole('heading', { name: 'Words this project uses in its own way' }),
    ).not.toBeInTheDocument();
  },
};

export const NoMatch: Story = {
  args: { glossary: glossaryFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter the glossary' }), 'xyzzy');

    await expect(await canvas.findByText('No term matches “xyzzy”.')).toBeInTheDocument();
    await expect(canvas.queryAllByRole('term')).toHaveLength(0);

    await userEvent.click(canvas.getByRole('button', { name: 'Clear the filter' }));
    await expect(canvas.getAllByRole('term')).toHaveLength(glossaryFixture.entries.length);
    await expect(canvas.getByRole('searchbox', { name: 'Filter the glossary' })).toHaveFocus();
  },
};
