import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import OrgSnapshotCard from './OrgSnapshotCard';
import { buildBox, buildFigure, buildSubCount, type FigureSource } from './orgFigures';

const NOW = Date.now();

/** A finished, populated read — the only shape that produces a number. */
const read = (over: Partial<FigureSource> = {}): FigureSource => ({
  isReading: false,
  complete: true,
  lastFullWalkAt: NOW - 20 * 60 * 1000,
  count: 0,
  error: null,
  ...over,
});

/** The two findings' counts, so a story can vary them independently. */
interface Slices {
  /** Row 1: rules whose status is `INACTIVE`. */
  paused: number;
  /** Row 2: groups with no members that no rule fills. */
  emptyUnfilled: number;
}

const NO_SLICES: Slices = { paused: 0, emptyUnfilled: 0 };

/** The two boxes the card is built from, in row order. */
const boxes = (groups: FigureSource, rules: FigureSource, slices: Slices = NO_SLICES) => {
  const groupsNamed = { source: groups, noun: 'groups' };
  const rulesNamed = { source: rules, noun: 'group rules' };

  return [
    buildBox(buildFigure('rules', 'Group rules', 'bolt', rules), 'rules', 'group rules', [
      buildSubCount({
        key: 'rules-paused',
        label: 'Group rules paused',
        icon: 'pause',
        counted: rulesNamed,
        count: slices.paused,
        request: { tab: 'rules', view: 'paused' },
      }),
    ]),
    buildBox(buildFigure('groups', 'Groups', 'users', groups), 'groups', 'groups', [
      buildSubCount({
        key: 'groups-empty-unfilled',
        label: 'Groups with no members that no rule fills',
        icon: 'users',
        counted: groupsNamed,
        gates: [rulesNamed],
        count: slices.emptyUnfilled,
        request: { tab: 'groups', view: 'empty-no-rules' },
      }),
    ]),
  ];
};

const meta = {
  title: 'Home/OrgSnapshotCard',
  component: OrgSnapshotCard,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    // heading-order disabled: the section heading renders as an `h3` out of the
    // app shell, with no `h1` above it.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          'What is worth fixing in this org, as a findings list two rows long. Each row is one actionable count — *4 group rules paused* — and pressing it opens that tab with the matching filter applied; the collection totals sit underneath as a caption. Everything is read from the background-owned org snapshot, so a warm org renders the whole card at zero requests.\n\n' +
          'A figure is a number **only** when its collection’s last walk finished. Anything else gets its own copy — a skeleton while reading, a floor when the walk was interrupted, an em dash and a sentence naming the missing read when nothing was read — and only a finished figure is ever a control. The footnote quotes the **oldest** walk behind the card, and says so rather than guessing when any collection is unwalked.',
      },
    },
  },
  argTypes: {
    boxes: { description: 'One entry per collection: its total, and the findings drawn from it.' },
    readAt: { description: 'Oldest finished walk, or null when there is none.' },
    onRefresh: { description: 'Force a full walk of every collection behind the card.' },
    canRefresh: { description: 'False with no connected Okta tab.' },
    onOpenTab: { description: 'Open a tab unfiltered — what a total in the caption does.' },
    onOpenListView: { description: 'Open a tab filtered — what a finding does.' },
  },
  args: {
    onRefresh: fn(),
    onOpenTab: fn(),
    onOpenListView: fn(),
    isRefreshing: false,
    canRefresh: true,
    readAt: NOW - 20 * 60 * 1000,
    boxes: boxes(read({ count: 412 }), read({ count: 38 }), { paused: 4, emptyUnfilled: 31 }),
  },
} satisfies Meta<typeof OrgSnapshotCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A warm org: every number is exact, both rows are controls, and each announces its count in its name. */
export const Warm: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Group rules paused — 4' }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'Groups with no members that no rule fills — 31' }),
    ).toBeInTheDocument();
    await expect(canvas.getByText(/Counts as Okta reports them/)).toBeInTheDocument();
  },
};

/** A genuinely empty org — the one legitimate zero. A walked `0` is an answer, so the row renders it, uncontrolled. */
export const EmptyOrg: Story = {
  args: { boxes: boxes(read(), read()) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText('0')).toHaveLength(2);
    await expect(
      canvas.queryByRole('button', { name: /Group rules paused/ }),
    ).not.toBeInTheDocument();
  },
};

/** An org with exactly one of everything: each finding's note agrees with its own number, singular included. */
export const SingleItemOrg: Story = {
  args: {
    boxes: boxes(read({ count: 1 }), read({ count: 1 }), { paused: 1, emptyUnfilled: 1 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('of 1 group')).toBeInTheDocument();
    await expect(canvas.getByText('of 1 group rule')).toBeInTheDocument();
    await expect(canvas.queryByText(/of 1 \w+s\b/)).not.toBeInTheDocument();
  },
};

/** The first read is still in flight: skeleton lines and a placeholder holding the number slot's width. Never a zero. */
export const Reading: Story = {
  args: {
    readAt: null,
    boxes: boxes(read({ isReading: true }), read({ isReading: true })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status', { name: 'Reading Group rules paused' })).toBeVisible();
    await expect(canvas.queryByText('0')).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /paused/ })).not.toBeInTheDocument();
  },
};

/**
 * A cold org, nothing walked yet: em dashes, a sentence per row naming the missing
 * read, and no age line. The rows stay, so "nothing to fix" and "nothing known"
 * never look identical.
 */
export const NeverRead: Story = {
  args: {
    readAt: null,
    boxes: boxes(
      read({ complete: false, lastFullWalkAt: null }),
      read({ complete: false, lastFullWalkAt: null }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Group rules have not been read yet.')).toBeInTheDocument();
    // The card says why there is no age rather than going quiet — but it still
    // states none, which is what the rule is actually about. Nothing renders a
    // relative time, and the totals caption is absent entirely.
    await expect(canvas.getByText(/No age stated/)).toBeInTheDocument();
    await expect(canvas.queryByText(/ago/)).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /groups$/ })).not.toBeInTheDocument();
  },
};

/** An unreadable finding offers nothing to press: no button, no chevron, only the sentence naming the missing read. */
export const UnavailableRowIsNotAControl: Story = {
  args: {
    readAt: null,
    boxes: boxes(
      read({ complete: false, lastFullWalkAt: null }),
      read({ complete: false, lastFullWalkAt: null }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByText('Group rules paused').closest('li');
    await expect(row).not.toBeNull();
    await expect(within(row as HTMLElement).queryByRole('button')).not.toBeInTheDocument();

    // Pressing where the control would have been does nothing at all.
    await userEvent.click(row as HTMLElement);
    await expect(args.onOpenListView).not.toHaveBeenCalled();
  },
};

/** The group walk was interrupted, so the count survives as a floor that says "at least" — and stays a control. */
export const PartialWalk: Story = {
  args: {
    boxes: boxes(read({ count: 120, complete: false }), read({ count: 38 }), {
      paused: 4,
      emptyUnfilled: 31,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('At least — the last read of groups did not finish.'),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'Groups with no members that no rule fills — 31' }),
    ).toBeInTheDocument();
    // The caption says it too, rather than quoting the floor as a total.
    await expect(canvas.getByRole('button', { name: 'at least 120 groups' })).toBeInTheDocument();
  },
};

/**
 * Groups walked cleanly and rules were never read, so row 2 states no number rather
 * than reporting all 412 groups as unfilled: an incomplete rule list corrupts that
 * answer instead of shortening it.
 */
export const CrossCollectionSuppressed: Story = {
  args: {
    readAt: null,
    boxes: boxes(read({ count: 412 }), read({ complete: false, lastFullWalkAt: null }), {
      paused: 0,
      emptyUnfilled: 412,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The absence is the assertion: 412 must not appear as the unfilled count,
    // and the row must not be a control.
    await expect(canvas.queryByText('412')).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole('button', { name: /Groups with no members/ }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByText('Needs group rules, which have not been read.'),
    ).toBeInTheDocument();
  },
};

/** Pressing a finding opens the filtered list it counted: the figure and its destination are one descriptor. */
export const FindingOpensTheList: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Groups with no members that no rule fills — 31' }),
    );
    await expect(args.onOpenListView).toHaveBeenCalledWith({
      tab: 'groups',
      view: 'empty-no-rules',
    });
  },
};

/** The caption's totals open their tab unfiltered. */
export const TotalOpensTheTab: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '412 groups' }));
    await expect(args.onOpenTab).toHaveBeenCalledWith('groups');
  },
};

/** A read that failed with no status behind it: the copy says what is known and stops. */
export const ReadFailed: Story = {
  args: {
    readAt: null,
    boxes: boxes(
      read({ count: 412 }),
      read({ complete: false, lastFullWalkAt: null, error: 'Failed to load from Okta' }),
      { paused: 0, emptyUnfilled: 0 },
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Group rules have not been read yet.')).toBeInTheDocument();
    await expect(canvas.queryByText(/403/)).not.toBeInTheDocument();
  },
};

/**
 * Refresh in flight — a real, forced walk. One control for the whole card, not
 * one per row: `syncSnapshot` is org-wide and coalesces concurrent callers, so a
 * per-row refresh could not refresh only that row.
 */
export const Refreshing: Story = {
  args: { isRefreshing: true },
};

/** No Okta tab connected: the stored figures still show, Refresh cannot run. */
export const Disconnected: Story = {
  args: { canRefresh: false },
};
