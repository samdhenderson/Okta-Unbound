import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PinnedCard from './PinnedCard';
import { useHomePinned, type HomePinned } from '../../../hooks/useHomePinned';
import type { WorkingSetKind, WorkingSetRef } from '../../../../shared/storage/workingSetStore';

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
const RULE: WorkingSetRef = {
  kind: 'rule',
  id: '0prFAKE0000000000001',
  name: 'Engineering auto-assign',
  lastSeenAt: 1,
};

const state = (extra: Partial<HomePinned> = {}): HomePinned => ({
  total: 2,
  pins: [ENGINEERING, JOE],
  unpin: { released: null, unpin: fn(), undo: fn(), dismiss: fn() },
  ...extra,
});

const meta = {
  title: 'Components/App screens/Home/Pinned/PinnedCard',
  component: PinnedCard,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Home’s Pinned section: one compact row per pin, which opens it, with Unpin at the ' +
          'row’s end and Undo after an unpin. It does not exist until something is pinned, and ' +
          'stays while an Undo is on offer.',
      },
    },
  },
  args: {
    pinned: state(),
    canOpen: (_kind: WorkingSetKind): boolean => true,
    onOpen: fn(),
  },
} satisfies Meta<typeof PinnedCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two pins: a row opens its pin, and its end unpins it. */
export const Pins: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('region', { name: 'Pinned' })).toHaveTextContent('2');
    await expect(canvas.getAllByRole('listitem')).toHaveLength(2);
    await userEvent.click(canvas.getByRole('button', { name: 'Open Joe Park' }));
    await expect(args.onOpen).toHaveBeenCalledWith(JOE);
    await userEvent.click(canvas.getByRole('button', { name: 'Unpin Engineering' }));
    await expect(args.pinned.unpin.unpin).toHaveBeenCalledWith(ENGINEERING);
  },
};

/** A kind this build cannot open: its row is not pressable, and still unpins. */
export const CannotOpen: Story = {
  args: {
    pinned: state({ total: 2, pins: [ENGINEERING, RULE] }),
    canOpen: (kind: WorkingSetKind): boolean => kind !== 'rule',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Open Engineering' })).toBeInTheDocument();
    await expect(
      canvas.queryByRole('button', { name: 'Open Engineering auto-assign' }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'Unpin Engineering auto-assign' }),
    ).toBeInTheDocument();
  },
};

/** The last pin was just unpinned: the section stays for its Undo. */
export const UndoTheLastPin: Story = {
  args: {
    pinned: state({
      total: 0,
      pins: [],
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
    workingSet: {
      pinned: pins,
      forget: (kind, id) => setPins((all) => all.filter((p) => p.kind !== kind || p.id !== id)),
      restorePin: (ref, index) =>
        setPins((all) => [...all.slice(0, index), ref, ...all.slice(index)]),
    },
  });
  return <PinnedCard pinned={pinned} canOpen={() => true} onOpen={fn()} />;
};

/** Unpin moves focus to Undo; Undo restores the row and puts focus back on it. */
export const FocusSurvivesUnpin: Story = {
  render: () => <LivePinned />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Unpin Engineering' }));
    const undo = await canvas.findByRole('button', { name: 'Undo' });
    await expect(undo).toHaveFocus();
    await expect(canvas.queryByRole('button', { name: 'Open Engineering' })).toBeNull();
    await userEvent.click(undo);
    await expect(canvas.getByRole('button', { name: 'Open Engineering' })).toHaveFocus();
  },
};

/** Nothing pinned and nothing to undo: no section at all. */
export const Nothing: Story = {
  args: { pinned: state({ total: 0, pins: [] }) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('region')).not.toBeInTheDocument();
  },
};
