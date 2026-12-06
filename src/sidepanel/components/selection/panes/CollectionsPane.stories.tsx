import type React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import CollectionsPane from './CollectionsPane';
import { OrgEntityIndexProvider } from '../../../contexts/OrgEntityIndexContext';
import type { Collection } from '../../../selection/collectionStore';

/** A fixed clock, so the saved date in a story never moves under the snapshot. */
const SAVED_AT = Date.UTC(2026, 2, 5, 9, 30);

const TWO: Collection[] = [
  {
    id: 'col-1',
    name: 'Payments on-call',
    savedAt: SAVED_AT,
    rows: [
      { kind: 'user', id: '00uFAKE0001', name: 'Dana Example' },
      { kind: 'group', id: '00gFAKE0001' },
    ],
  },
  {
    id: 'col-2',
    name: 'App owners',
    savedAt: SAVED_AT,
    rows: [{ kind: 'app', id: '0oaFAKE0001' }],
  },
];

/** The Collections pane: the org's saved cohorts, and what it costs to load one back. */
const meta = {
  title: 'Components/App screens/Selection/Panes/CollectionsPane',
  component: CollectionsPane,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The saved-collections list, plus the loader and the three outcomes a load can end in: a ' +
          'stated request cost to confirm before anything is spent, a refusal when the basket would ' +
          'pass its per-kind limit, and a refusal when a row cannot be named at all. A partial load ' +
          'is never landed — it would hand the next verb a smaller set than the one that was kept.',
      },
    },
  },
  // `useOrgEntityIndex` throws outside its provider, and the loader reaches it to
  // name a collection's ids without a request. With a null origin it reads
  // nothing and syncs nothing — the state a disconnected panel is in.
  decorators: [
    (Story: React.ComponentType) => (
      <OrgEntityIndexProvider oktaOrigin={null} targetTabId={null} enabled={false}>
        <Story />
      </OrgEntityIndexProvider>
    ),
  ],
  args: {
    query: '',
    addMany: fn(() => ({ basket: { picked: [] }, added: 0, alreadyPicked: 0, refused: 0 })),
    onDelete: fn(),
    onRename: fn(async () => ({ collections: TWO, saved: TWO[0] ?? null, refused: null })),
  },
} satisfies Meta<typeof CollectionsPane>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The org has collections — each row names what it holds and offers Load. */
export const WithCollections: Story = {
  args: { collections: TWO, isReading: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Payments on-call')).toBeInTheDocument();
    await expect(canvas.getByText('App owners')).toBeInTheDocument();
    await expect(canvas.queryByText('No saved collections')).not.toBeInTheDocument();
  },
};

/** Nothing saved, and the read has settled — the absence is stated. */
export const NothingSaved: Story = {
  args: { collections: [], isReading: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('No saved collections')).toBeInTheDocument();
  },
};

/**
 * The first read is still in flight. A list that has not been read yet is not
 * "no collections", so nothing is claimed either way — the assertion that would
 * catch a regression to an empty state shown over an unfinished read.
 */
export const StillReading: Story = {
  args: { collections: [], isReading: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('No saved collections')).not.toBeInTheDocument();
  },
};
