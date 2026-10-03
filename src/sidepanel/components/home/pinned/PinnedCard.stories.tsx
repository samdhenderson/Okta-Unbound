import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PinnedCard from './PinnedCard';
import { useHomePinned, type HomePinned } from '../../../hooks/useHomePinned';
import type { EntityFactsApi } from '../../../entityFacts/entityFacts';
import type { WorkingSetRef } from '../../../../shared/storage/workingSetStore';

const ENGINEERING: WorkingSetRef = {
  kind: 'group',
  id: '00gFAKE0000000000001',
  name: 'Engineering',
  lastSeenAt: 1,
};
const JOE: WorkingSetRef = {
  kind: 'user',
  id: '00uFAKE0000000000001',
  name: 'Joe Park',
  lastSeenAt: 1,
};

const state = (extra: Partial<HomePinned> = {}): HomePinned => ({
  total: 2,
  kinds: ['group', 'user'],
  filter: 'all',
  setFilter: fn(),
  shown: [ENGINEERING, JOE],
  selected: ENGINEERING,
  select: fn(),
  detail: { lookup: null, isLoading: true, failed: false, readAt: null, refresh: fn() },
  readable: true,
  asks: [],
  unpin: { released: null, unpin: fn(), undo: fn(), dismiss: fn() },
  ...extra,
});

const meta = {
  title: 'Home/Pinned/PinnedCard',
  component: PinnedCard,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Home’s Pinned section: the pins as a rail, the selected one described below, and ' +
          'Undo after an unpin. It does not exist until something is pinned, and stays while ' +
          'an Undo is on offer.',
      },
    },
  },
  args: {
    pinned: state(),
    onAsk: fn(),
    canOpen: (): boolean => true,
    onOpen: fn(),
  },
} satisfies Meta<typeof PinnedCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two pins, the first selected and being read. */
export const Pins: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('region', { name: 'Pinned' })).toHaveTextContent('2');
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
    await expect(args.onOpen).toHaveBeenCalledWith(ENGINEERING);
    await userEvent.click(canvas.getByRole('button', { name: 'Unpin' }));
    await expect(args.pinned.unpin.unpin).toHaveBeenCalledWith(ENGINEERING);
  },
};

/** A kind this build cannot open: Open is omitted, not disabled. */
export const CannotOpen: Story = {
  args: { canOpen: () => false },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByRole('button', { name: 'Open' }),
    ).not.toBeInTheDocument();
  },
};

/** The last pin was just unpinned: the section stays for its Undo. */
export const UndoTheLastPin: Story = {
  args: {
    pinned: state({
      total: 0,
      kinds: [],
      shown: [],
      selected: null,
      unpin: { released: JOE, unpin: fn(), undo: fn(), dismiss: fn() },
    }),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent('Unpinned Joe Park.');
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(args.pinned.unpin.undo).toHaveBeenCalled();
  },
};

/** A working set held in story state, so Unpin and Undo really move the pins. */
const LivePinned: React.FC = () => {
  const [pins, setPins] = useState([ENGINEERING, JOE]);
  const pinned = useHomePinned({
    api: { makeApiRequest: fn() } as unknown as EntityFactsApi,
    oktaOrigin: 'https://example.okta.com',
    workingSet: {
      pinned: pins,
      forget: (kind, id) => setPins((all) => all.filter((p) => p.kind !== kind || p.id !== id)),
      restorePin: (ref, index) =>
        setPins((all) => [...all.slice(0, index), ref, ...all.slice(index)]),
    },
    enabled: false,
  });
  return <PinnedCard pinned={pinned} onAsk={fn()} canOpen={() => true} onOpen={fn()} />;
};

/** Unpin moves focus to Undo; Undo moves it back to the rail, so the keyboard keeps its place. */
export const FocusSurvivesUnpin: Story = {
  render: () => <LivePinned />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Unpin' }));
    const undo = await canvas.findByRole('button', { name: 'Undo' });
    await expect(undo).toHaveFocus();
    await expect(canvas.getByRole('button', { name: 'Joe Park' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(undo);
    await expect(canvas.getByRole('button', { name: 'Joe Park' })).toHaveFocus();
    await expect(canvas.getByRole('button', { name: 'Engineering' })).toBeInTheDocument();
  },
};

/** Nothing pinned and nothing to undo: no section at all. */
export const Nothing: Story = {
  args: { pinned: state({ total: 0, kinds: [], shown: [], selected: null }) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('region')).not.toBeInTheDocument();
  },
};
