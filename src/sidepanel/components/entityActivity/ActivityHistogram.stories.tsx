import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { TimeWindowFilter } from '../../activity/activityFilterModel';
import type { HistogramItem } from '../../activity/activityHistogram';
import type { ActivityKind } from '../../activity/activitySentences';
import ActivityHistogram from './ActivityHistogram';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-03T16:00:00.000Z');
const windowOf = (ms: number) => ({
  since: new Date(NOW - ms).toISOString(),
  until: new Date(NOW).toISOString(),
});

/** A repeatable stream of placeholder events: no randomness, so every run draws the same. */
function events(
  count: number,
  from: number,
  to: number,
  { refusedEvery = 9, tier1Every = 0 }: { refusedEvery?: number; tier1Every?: number } = {},
): HistogramItem[] {
  const kinds: ActivityKind[] = ['signin', 'signin', 'signin', 'membership', 'policies', 'account'];
  let seed = 7;
  const next = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
  return Array.from({ length: count }, (_, i) => {
    // Bunch the day toward working hours: the square of a uniform draw leans late.
    const at = Math.round(from + (to - from) * Math.sqrt(next()));
    return {
      id: `00uFAKE${i}`,
      at,
      kind: kinds[i % kinds.length],
      outcomeClass: refusedEvery > 0 && i % refusedEvery === 0 ? 'refused' : 'landed',
      typeTier: tier1Every > 0 && i % tier1Every === 0 ? 1 : 3,
    } satisfies HistogramItem;
  });
}

const noOlder = { available: false, reading: false, failed: false, onReadMore: fn() };

/**
 * Timeline A: events per bucket, refused at the foot of each bar, tier-1 diamonds above,
 * and a range you press, drag or key to select.
 */
const meta = {
  title: 'Components/App screens/Activity/ActivityHistogram',
  component: ActivityHistogram,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelDefault' } },
  args: {
    items: events(400, NOW - DAY, NOW, { tier1Every: 57 }),
    window: windowOf(DAY),
    read: { readFrom: NOW - DAY, complete: true },
    range: null,
    onRange: fn(),
    kinds: { include: [], exclude: [] },
    onKind: fn(),
    refusedOnly: false,
    onRefused: fn(),
    onOpenItem: fn(),
    pointedAt: null,
    older: noOlder,
  },
  render: function Render(args) {
    const [range, setRange] = useState<TimeWindowFilter | null>(args.range);
    const [kinds, setKinds] = useState(args.kinds);
    return (
      <ActivityHistogram
        {...args}
        range={range}
        kinds={kinds}
        onRange={(next) => {
          setRange(next);
          args.onRange(next);
        }}
        onKind={(kind) => {
          setKinds((now) => ({
            ...now,
            include: now.include.includes(kind)
              ? now.include.filter((k) => k !== kind)
              : [...now.include, kind],
          }));
          args.onKind(kind);
        }}
      />
    );
  },
} satisfies Meta<typeof ActivityHistogram>;

export default meta;
type Story = StoryObj<typeof meta>;

const sliderOf = (canvasElement: HTMLElement) =>
  within(canvasElement).getByRole('slider', { name: 'Events over time' });

/** Arrow keys preview a bucket, Enter commits it as the Window range, Escape clears it. */
export const Day: Story = {
  play: async ({ canvasElement, args }) => {
    const slider = sliderOf(canvasElement);
    slider.focus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    await expect(slider.getAttribute('aria-valuetext')).toMatch(/events|none/);
    await expect(args.onRange).not.toHaveBeenCalled();
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}{Enter}');
    await waitFor(() => expect(args.onRange).toHaveBeenCalledTimes(1));
    const [range] = (args.onRange as ReturnType<typeof fn>).mock.calls[0] as [TimeWindowFilter];
    // Inclusive: it ends a millisecond before the next bucket, or at the window's end.
    await expect(range.to).toBeGreaterThan(range.from);
    await waitFor(() => expect(slider.getAttribute('aria-valuetext')).toMatch(/selected$/));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(args.onRange).toHaveBeenLastCalledWith(null));
  },
};

export const Week: Story = {
  args: {
    items: events(900, NOW - 7 * DAY, NOW, { tier1Every: 90 }),
    window: windowOf(7 * DAY),
    read: { readFrom: NOW - 7 * DAY, complete: true },
  },
};

export const Month: Story = {
  args: {
    items: events(2600, NOW - 30 * DAY, NOW, { tier1Every: 400 }),
    window: windowOf(30 * DAY),
    read: { readFrom: NOW - 30 * DAY, complete: true },
  },
};

export const Quarter: Story = {
  args: {
    items: events(4200, NOW - 90 * DAY, NOW, { tier1Every: 700 }),
    window: windowOf(90 * DAY),
    read: { readFrom: NOW - 90 * DAY, complete: true },
  },
};

/** The older part of the window was not read: it is hatched and carries no count. */
export const PartlyRead: Story = {
  args: {
    items: events(300, NOW - 9 * HOUR, NOW),
    read: { readFrom: NOW - 9 * HOUR, complete: false },
    older: { available: true, reading: false, failed: false, onReadMore: fn() },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('svg')?.textContent).toContain('Not read');
    const slider = sliderOf(canvasElement);
    slider.focus();
    await userEvent.keyboard('{Home}{Enter}');
    await waitFor(() =>
      expect(
        within(canvasElement).getByRole('button', { name: /Read \d+ more pages/ }),
      ).toBeVisible(),
    );
  },
};

export const EmptyWindow: Story = {
  args: { items: [] },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('svg')?.textContent).toContain('None in 24 hours');
  },
};

/** One event: one bar, a maximum of 1, and Enter opens the event. */
export const OneEvent: Story = {
  args: { items: events(1, NOW - 5 * HOUR, NOW - 5 * HOUR, { refusedEvery: 0 }) },
  play: async ({ canvasElement, args }) => {
    const slider = sliderOf(canvasElement);
    slider.focus();
    await userEvent.keyboard('{Home}');
    // The single event lies in one bucket; walk to it with the next-key-bucket search.
    for (let step = 0; step < 200; step += 1) {
      if (/, 1 event(,|$)/.test(slider.getAttribute('aria-valuetext') ?? '')) break;
      await userEvent.keyboard('{ArrowRight}');
    }
    await expect(slider.getAttribute('aria-valuetext')).toMatch(/, 1 event(,|$)/);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(args.onOpenItem).toHaveBeenCalledWith('00uFAKE0'));
  },
};

/** 3,000 events in one hour: a few full bars, and a zoom that splits them. */
export const DenseHour: Story = {
  args: { items: events(3000, NOW - 2 * HOUR, NOW - HOUR, { refusedEvery: 25 }) },
};

export const Selected: Story = {
  args: { range: { from: NOW - 10 * HOUR, to: NOW - 6 * HOUR - 1 } },
};

/** A refused spike with the tier-1 marks it caused: filled diamonds are refused. */
export const RefusedSpike: Story = {
  args: {
    items: [
      ...events(300, NOW - DAY, NOW, { refusedEvery: 0, tier1Every: 0 }),
      ...events(90, NOW - 7 * HOUR, NOW - 6 * HOUR, { refusedEvery: 1, tier1Every: 30 }).map(
        (item, i) => ({ ...item, id: `00uSPIKE${i}` }),
      ),
    ],
  },
};

/** Drag a range, zoom to it with the button, step back with the crumb, reset with 0. */
export const Zoomed: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const slider = sliderOf(canvasElement);
    const rect = slider.getBoundingClientRect();
    const y = rect.top + 40;
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: slider, coords: { clientX: rect.left + 200, clientY: y } },
      { target: slider, coords: { clientX: rect.left + 280, clientY: y } },
      { keys: '[/MouseLeft]', target: slider, coords: { clientX: rect.left + 280, clientY: y } },
    ]);
    await waitFor(() => expect(args.onRange).toHaveBeenCalled());
    await userEvent.click(await canvas.findByRole('button', { name: 'Zoom to selection' }));
    const crumb = await canvas.findByRole('button', { name: /Zoom out to/ });
    await userEvent.click(crumb);
    await waitFor(() => expect(canvas.queryByRole('button', { name: /Zoom out to/ })).toBeNull());
    slider.focus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(args.onRange).toHaveBeenLastCalledWith(null));
  },
};

/** The kind row narrows by kind; the refused entry narrows by outcome. */
export const KindToggle: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /^Sign-ins/ }));
    await expect(args.onKind).toHaveBeenCalledWith('signin');
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: /^Sign-ins/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    await userEvent.click(canvas.getByRole('button', { name: /refused/ }));
    await expect(args.onRefused).toHaveBeenCalled();
  },
};

/** The narrowest panel: the plot and its labels still fit. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
};
