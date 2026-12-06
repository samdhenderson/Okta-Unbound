import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import StopReadout from './StopReadout';
import type { InstrumentLane } from '../../activity/instrument';
import { instrumentStops } from '../../activity/instrumentStops';

const t = (iso: string) => Date.parse(iso);
const SINCE = t('2026-11-27T00:00:00.000Z');
const UNTIL = t('2026-12-03T16:00:00.000Z');

/** A sample person's sign-ins and check-ins; placeholder places. */
const LANES: InstrumentLane[] = [
  {
    key: 'mac',
    label: 'Managed Mac',
    marks: [
      {
        kind: 'span',
        key: 'stretch',
        itemIds: [],
        from: t('2026-12-01T07:50:00.000Z'),
        to: t('2026-12-01T18:10:00.000Z'),
        tone: 'primary',
        label: 'Checking in from Denver',
      },
    ],
  },
  {
    key: 'signins',
    label: 'Sign-ins',
    noun: ['sign-in', 'sign-ins'],
    marks: [
      {
        kind: 'point',
        key: 'workday',
        itemIds: [],
        at: t('2026-12-02T08:51:00.000Z'),
        tone: 'primary',
        label: 'Signed in · Workday',
      },
      {
        kind: 'point',
        key: 'zoom',
        itemIds: [],
        at: t('2026-12-02T08:55:00.000Z'),
        tone: 'primary',
        label: 'Signed in · Zoom',
      },
    ],
  },
];
const STOPS = instrumentStops(LANES, (at) => 6 + ((at - SINCE) / (UNTIL - SINCE)) * 308);
const CLUSTER = STOPS.find((stop) => stop.laneKey === 'signins') ?? null;

/** What the Activity picture has selected, read under the plot. */
const meta = {
  title: 'Components/App screens/Activity/StopReadout',
  component: StopReadout,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    viewport: { defaultViewport: 'sidepanelCompact' },
    docs: {
      description: {
        component:
          'What the Activity picture has selected, read in place under the plot. One event reads as the list’s own row; a cluster as a heading and its events; facts the list does not hold as each mark’s words.\n\n' +
          'With nothing selected it says nothing is marked at the playhead and offers the nearest stop either side; inside the unread part of the window it says that instead.',
      },
    },
  },
  args: {
    stop: CLUSTER,
    stops: STOPS,
    lanes: LANES,
    at: t('2026-12-02T08:55:00.000Z'),
    unreadBefore: null,
    onSelect: fn(),
  },
  argTypes: {
    stop: { description: 'The selected stop, or null in free time.' },
    stops: { description: 'Every stop, in keyboard order, for free time’s nearest offers.' },
    lanes: { description: 'The picture’s lanes.' },
    at: { description: 'The playhead.' },
    unreadBefore: {
      description: 'Before this nothing was read; null when the window was read whole.',
    },
    onSelect: { description: 'Select a stop (a free-time offer).' },
    describe: { description: 'The view’s own row for a stop the list does not hold.' },
    context: { description: 'Context the view adds under the stop.' },
  },
} satisfies Meta<typeof StopReadout>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two sign-ins four minutes apart: one stop, both read. */
export const Cluster: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^2 sign-ins, /)).toBeInTheDocument();
    await expect(canvas.getByText('Signed in · Workday')).toBeInTheDocument();
    await expect(canvas.getByText('Signed in · Zoom')).toBeInTheDocument();
  },
};

/** Nothing selected between stops: both neighbours are offered. */
export const FreeTime: Story = {
  args: { stop: null, at: t('2026-11-29T12:00:00.000Z') },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText(/^Nothing is marked at /)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: /→$/ }));
    await expect(args.onSelect).toHaveBeenCalledWith(STOPS[0]);
  },
};

/** Inside a check-in stretch: the stretch is stated. */
export const InsideASpan: Story = {
  args: { stop: null, at: t('2026-12-01T12:00:00.000Z') },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Checking in from Denver$/)).toBeInTheDocument();
  },
};

/** Inside the unread part: what was not read is said, never "nothing happened". */
export const Unread: Story = {
  args: {
    stop: null,
    at: t('2026-11-28T12:00:00.000Z'),
    unreadBefore: t('2026-11-30T00:00:00.000Z'),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^Events before .+ were not read\.$/)).toBeInTheDocument();
  },
};
