import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupSearchBar from './GroupSearchBar';

/** The groups search input row; swaps its bound query by search mode. */
const meta = {
  title: 'Components/App screens/Groups/GroupSearchBar',
  component: GroupSearchBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The groups search input row. It binds to a different query depending on the search mode: `live` queries Okta directly and shows a trailing spinner while a request is in flight, while `cached` filters the already-loaded list client-side.',
      },
    },
  },
  argTypes: {
    searchMode: {
      description: '`live` queries Okta directly; `cached` filters the loaded list.',
    },
    liveSearchQuery: { description: 'Query bound in live mode.' },
    onLiveSearchQueryChange: { description: 'Fired as the live-mode query changes.' },
    searchQuery: { description: 'Query bound in cached mode.' },
    onSearchQueryChange: { description: 'Fired as the cached-mode query changes.' },
    isLiveSearching: {
      description: 'Whether a live search is in flight (shows the trailing spinner).',
    },
  },
  args: {
    searchMode: 'cached',
    liveSearchQuery: '',
    onLiveSearchQueryChange: fn(),
    searchQuery: '',
    onSearchQueryChange: fn(),
    isLiveSearching: false,
  },
} satisfies Meta<typeof GroupSearchBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Cached mode, empty query. */
export const Default: Story = {
  render: (args) => (
    <div style={{ width: 360 }}>
      <GroupSearchBar {...args} />
    </div>
  ),
};

/** Cached mode with a typed query. */
export const CachedWithQuery: Story = {
  args: { searchQuery: 'engineering' },
  render: Default.render,
};

/** Live mode, no query yet. */
export const LiveMode: Story = {
  args: { searchMode: 'live' },
  render: Default.render,
};

/** Live mode with a query and the spinner shown while the request is in flight. */
export const LiveSearching: Story = {
  args: { searchMode: 'live', liveSearchQuery: 'admins', isLiveSearching: true },
  render: Default.render,
};

/**
 * Holds each mode's query in real state so typing is reflected back into the field.
 */
const SearchHarness = (args: React.ComponentProps<typeof GroupSearchBar>) => {
  const [cached, setCached] = useState('');
  const [live, setLive] = useState('');
  return (
    <div style={{ width: 360 }}>
      <GroupSearchBar
        {...args}
        searchQuery={cached}
        onSearchQueryChange={setCached}
        liveSearchQuery={live}
        onLiveSearchQueryChange={setLive}
      />
    </div>
  );
};

/**
 * Type into the cached-mode field: the bound query updates on every keystroke.
 * The field is found by its accessible name, not its placeholder — a placeholder
 * names nothing.
 */
export const TypingACachedQuery: Story = {
  render: (args) => <SearchHarness {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('textbox', { name: 'Filter loaded groups' });
    await userEvent.type(field, 'engineering');
    await expect(field).toHaveValue('engineering');
  },
};

/** The live-mode field is a separate binding — the same typing drives `liveSearchQuery`. */
export const TypingALiveQuery: Story = {
  args: { searchMode: 'live' },
  render: (args) => <SearchHarness {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('textbox', { name: 'Search all groups in Okta' });
    await userEvent.type(field, 'admins');
    await expect(field).toHaveValue('admins');
  },
};
