import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import ActivityInstrument from './ActivityInstrument';
import {
  INSTRUMENT_AXIS_H,
  INSTRUMENT_LABEL_H,
  INSTRUMENT_LANE_H,
  INSTRUMENT_MARK_H,
  INSTRUMENT_PAD_X,
  markRef,
  type InstrumentLane,
} from '../../activity/instrument';
import type { InstrumentSelection } from '../../activity/instrumentStops';

const WEEK = { since: '2026-11-27T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const t = (iso: string) => Date.parse(iso);

/** A sample person's week: placeholder places and documentation IP ranges. */
const LANES: InstrumentLane[] = [
  {
    key: 'mac',
    label: 'Managed Mac · Kandji Passport',
    noun: ['stretch of check-ins', 'stretches of check-ins'],
    marks: [
      ['2026-11-27T07:50:00.000Z', '2026-11-27T18:10:00.000Z', 'primary', 'Denver'],
      [
        '2026-11-28T11:00:00.000Z',
        '2026-11-28T13:30:00.000Z',
        'warning',
        'Boulder (another place)',
      ],
      ['2026-11-30T07:50:00.000Z', '2026-11-30T18:10:00.000Z', 'primary', 'Denver'],
      ['2026-12-01T07:50:00.000Z', '2026-12-01T18:10:00.000Z', 'primary', 'Denver'],
      ['2026-12-02T07:50:00.000Z', '2026-12-02T23:30:00.000Z', 'primary', 'Denver'],
      ['2026-12-03T07:50:00.000Z', '2026-12-03T16:00:00.000Z', 'primary', 'Denver'],
    ].map(([from, to, tone, place]) => ({
      kind: 'span' as const,
      key: `stretch:${from}`,
      itemIds: [],
      from: t(from),
      to: t(to),
      tone: tone as 'primary' | 'warning',
      label: `Checking in from ${place}`,
    })),
  },
  {
    key: 'signins',
    label: 'Sign-ins',
    noun: ['sign-in', 'sign-ins'],
    marks: [
      {
        kind: 'point',
        key: 'slack',
        itemIds: [],
        at: t('2026-11-27T08:00:00.000Z'),
        tone: 'primary',
        label: 'Signed in · Slack',
      },
      {
        kind: 'point',
        key: 'workday',
        itemIds: [],
        at: t('2026-12-01T08:51:00.000Z'),
        tone: 'primary',
        label: 'Signed in · Workday',
      },
      {
        kind: 'point',
        key: 'zoom',
        itemIds: [],
        at: t('2026-12-01T08:55:00.000Z'),
        tone: 'primary',
        label: 'Signed in · Zoom',
      },
      {
        kind: 'point',
        key: 'lisbon',
        itemIds: [],
        at: t('2026-12-02T21:03:00.000Z'),
        tone: 'danger',
        strong: true,
        label: 'Signed in from Lisbon · Windows · Edge · new device',
      },
      {
        kind: 'tick',
        key: 'failed',
        itemIds: [],
        at: t('2026-12-03T09:14:00.000Z'),
        tone: 'danger',
        label: 'Sign-in failed · INVALID_CREDENTIALS',
      },
    ],
  },
  {
    key: 'access',
    label: 'Access changes',
    marks: [
      {
        kind: 'change',
        key: 'left-sales',
        itemIds: [],
        at: t('2026-11-30T14:20:00.000Z'),
        tone: 'accent',
        label: 'Left Sales – West',
      },
      {
        kind: 'change',
        key: 'joined-finance',
        itemIds: [],
        at: t('2026-12-03T10:02:00.000Z'),
        tone: 'accent',
        label: 'Joined Finance – AP',
      },
    ],
  },
];

/** Where a mark is drawn on the plot, in client coordinates. */
const markPoint = (slider: HTMLElement, laneIndex: number, at: number) => {
  const box = slider.getBoundingClientRect();
  const since = t(WEEK.since);
  const plotW = box.width - 2 * INSTRUMENT_PAD_X;
  return {
    clientX: box.left + INSTRUMENT_PAD_X + ((at - since) / (t(WEEK.until) - since)) * plotW,
    clientY:
      box.top +
      INSTRUMENT_AXIS_H +
      laneIndex * INSTRUMENT_LANE_H +
      INSTRUMENT_LABEL_H +
      INSTRUMENT_MARK_H / 2,
  };
};

/** The readout under the plot (the screen-reader table repeats every mark's words). */
const readoutOf = (canvas: ReturnType<typeof within>) =>
  within(canvas.getByRole('region', { name: 'Selected on the picture' }));

/** The playhead as the slider states it. */
const playheadOf = (slider: HTMLElement) => Number(slider.getAttribute('aria-valuenow'));

/**
 * Lanes of facts on one clock. A press selects the stop under it and the
 * readout under the plot reads it; the playhead answers "what was true right
 * then".
 */
const meta = {
  title: 'Components/App screens/Activity/ActivityInstrument',
  component: ActivityInstrument,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: {
    title: "Alex Rivera's week",
    window: WEEK,
    lanes: LANES,
    at: t('2026-12-02T21:03:00.000Z'),
    selected: { anchor: markRef('signins', 'lisbon') },
    onAtChange: fn(),
    onSelect: fn(),
    jumps: [
      { label: 'Lisbon sign-in', at: t('2026-12-02T21:03:00.000Z') },
      { label: 'Failed sign-in', at: t('2026-12-03T09:14:00.000Z') },
    ],
    legend: [
      { shape: 'span', tone: 'primary', words: 'Steady check-ins' },
      { shape: 'point', tone: 'primary', words: 'Sign-in' },
      { shape: 'tick', tone: 'danger', words: 'Failed' },
      { shape: 'change', tone: 'accent', words: 'Access change' },
    ],
    footnote: 'Built from 186 events read since Fri, Nov 27.',
  },
  render: function Render(args) {
    const [state, setState] = useState<{ at: number; selected: InstrumentSelection | null }>({
      at: args.at,
      selected: args.selected,
    });
    return (
      <ActivityInstrument
        {...args}
        at={state.at}
        selected={state.selected}
        onAtChange={(next) => {
          setState({ at: next, selected: null });
          args.onAtChange(next);
        }}
        onSelect={(stop) => {
          setState({ at: stop.at, selected: { anchor: stop.key } });
          args.onSelect(stop);
        }}
      />
    );
  },
} satisfies Meta<typeof ActivityInstrument>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The arrow keys go stop to stop, and the slider names the selection; Shift,
 * Page Up/Down and Home/End move the playhead in free time.
 */
export const Week: Story = {
  play: async ({ canvas }) => {
    const slider = canvas.getByRole('slider');
    slider.focus();
    await userEvent.keyboard('{ArrowRight}');
    // The next stop after the Lisbon sign-in: Thursday's first check-in.
    await expect(playheadOf(slider)).toBe(t('2026-12-03T07:50:00.000Z'));
    await expect(slider.getAttribute('aria-valuetext')).toMatch(/Checking in from Denver/);
    await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}');
    await expect(playheadOf(slider)).toBe(t('2026-12-03T06:50:00.000Z'));
    await expect(slider.getAttribute('aria-valuetext')).toMatch(/Nothing selected$/);
    await userEvent.keyboard('{PageDown}');
    await expect(playheadOf(slider)).toBe(t('2026-12-02T06:50:00.000Z'));
    await userEvent.keyboard('{End}');
    await expect(playheadOf(slider)).toBe(t(WEEK.until));
    // Clamped: a day past the end stays at the end.
    await userEvent.keyboard('{PageUp}');
    await expect(playheadOf(slider)).toBe(t(WEEK.until));
    await userEvent.keyboard('{Home}');
    await expect(playheadOf(slider)).toBe(t(WEEK.since));
    await userEvent.click(canvas.getByRole('button', { name: 'Failed sign-in' }));
    await expect(slider.getAttribute('aria-valuetext')).toMatch(/INVALID_CREDENTIALS/);
  },
};

/**
 * Two sign-ins four minutes apart draw as one stack, and one press of an arrow
 * passes both. Enter goes into the readout; Escape comes back to the plot with
 * the selection kept, and a second Escape clears it.
 */
export const ClusterSelected: Story = {
  args: {
    at: t('2026-12-01T08:55:00.000Z'),
    selected: { anchor: markRef('signins', 'zoom') },
  },
  play: async ({ canvas }) => {
    const slider = canvas.getByRole('slider');
    const readout = readoutOf(canvas);
    await expect(readout.getByText(/^2 sign-ins, /)).toBeInTheDocument();
    await expect(readout.getByText('Signed in · Workday')).toBeInTheDocument();
    await expect(readout.getByText('Signed in · Zoom')).toBeInTheDocument();
    await expect(slider.getAttribute('aria-valuetext')).toMatch(/Sign-ins: 2 sign-ins/);
    slider.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('region', { name: 'Selected on the picture' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(slider).toHaveFocus();
    await expect(slider.getAttribute('aria-valuetext')).toMatch(/2 sign-ins/);
    await userEvent.keyboard('{Escape}');
    await expect(slider.getAttribute('aria-valuetext')).toMatch(/Nothing selected$/);
    // The playhead stayed where the selection left it.
    await expect(playheadOf(slider)).toBe(t('2026-12-01T08:55:00.000Z'));
  },
};

/** A press on a mark selects it; the readout reads it under the plot. */
export const PressAMark: Story = {
  args: { at: t(WEEK.until), selected: null },
  play: async ({ canvas }) => {
    const slider = canvas.getByRole('slider');
    await waitFor(() => expect(slider.querySelector('svg')).not.toBeNull());
    await userEvent.pointer({
      keys: '[MouseLeft]',
      target: slider,
      coords: markPoint(slider, 2, t('2026-11-30T14:20:00.000Z')),
    });
    await expect(slider.getAttribute('aria-valuetext')).toMatch(/Left Sales – West/);
    await expect(readoutOf(canvas).getByText('Left Sales – West')).toBeInTheDocument();
  },
};

/**
 * Nothing selected: the readout says nothing is marked at the playhead and
 * offers the nearest stop either side.
 */
export const FreeTime: Story = {
  args: { at: t('2026-11-29T12:00:00.000Z'), selected: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^Nothing is marked at /)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: /→$/ }));
    await expect(canvas.getByRole('slider').getAttribute('aria-valuetext')).toMatch(
      /Checking in from Denver/,
    );
  },
};

/** Only part of the window was read: the older part is hatched and labelled, not drawn empty. */
export const PartlyRead: Story = {
  args: { unreadBefore: t('2026-11-30T00:00:00.000Z') },
};

/** The playhead inside the unread part: the readout says so rather than "nothing happened". */
export const UnreadMoment: Story = {
  args: {
    unreadBefore: t('2026-11-30T00:00:00.000Z'),
    at: t('2026-11-28T12:00:00.000Z'),
    selected: null,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^Events before .+ were not read\.$/)).toBeInTheDocument();
  },
};
