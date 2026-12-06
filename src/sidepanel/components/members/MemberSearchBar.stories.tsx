import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ReactElement } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import MemberSearchBar from './MemberSearchBar';

/** Search input for the member list, with a leading search icon and a clear button. */
const meta = {
  title: 'Components/App screens/Members/MemberSearchBar',
  component: MemberSearchBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Search input for the member list: a thin controlled wrapper over the shared `Input`, with a leading search icon and a clear button that appears only when the query is non-empty. The parent (`MemberExplorer`) owns the value and debounces it before filtering.',
      },
    },
  },
  argTypes: {
    value: { description: 'Current query text (controlled).' },
    onChange: { description: 'Called with the new query on each change / clear.' },
    placeholder: { description: 'Optional placeholder override.' },
  },
  args: {
    value: '',
    onChange: fn(),
  },
} satisfies Meta<typeof MemberSearchBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Empty query — placeholder text shown, no clear button. */
export const Default: Story = {};

/** Custom placeholder override. */
export const CustomPlaceholder: Story = {
  args: { placeholder: 'Search…' },
};

/** Non-empty query — the clear button appears. */
export const WithValue: Story = {
  args: { value: 'jane.doe' },
};

/** A long query still truncates/renders cleanly. */
export const LongText: Story = {
  args: { value: 'a very long search query that a user might paste into the box by mistake' },
};

/** A harness that owns the query, so typing and clearing actually change the field. */
const SearchHarness = (): ReactElement => {
  const [value, setValue] = useState('');
  return <MemberSearchBar value={value} onChange={setValue} />;
};

/** Typing reveals the clear button; clicking it empties the field and hides the button again. */
export const TypingAndClearing: Story = {
  render: () => <SearchHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('searchbox');
    await expect(canvas.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();

    await userEvent.type(field, 'jane');
    await expect(field).toHaveValue('jane');

    await userEvent.click(canvas.getByRole('button', { name: 'Clear search' }));
    await expect(field).toHaveValue('');
    await expect(canvas.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
  },
};
