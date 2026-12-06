import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SpreadBar from './SpreadBar';
import type { SpreadBarSegment } from './SpreadBar';
import {
  CHART_NONE_COLOR,
  CHART_OTHER_COLOR,
  INDIGO_RAMP,
  MFA_ENROLLMENT_PAINT,
} from '../../theme/chartPalette';

/** A four-value distribution painted from the sequential indigo ramp. */
const rampSegments: SpreadBarSegment[] = [
  { key: 'engineering', title: 'Engineering — 402 (31%)', count: 402, background: INDIGO_RAMP[0] },
  { key: 'sales', title: 'Sales — 288 (22%)', count: 288, background: INDIGO_RAMP[1] },
  { key: 'support', title: 'Support — 190 (15%)', count: 190, background: INDIGO_RAMP[2] },
  { key: 'finance', title: 'Finance — 120 (9%)', count: 120, background: INDIGO_RAMP[3] },
  { key: 'none', title: '(none) — 52 (4%)', count: 52, background: CHART_NONE_COLOR },
  {
    key: 'other',
    title: 'Other (14 values) — 232 (18%)',
    count: 232,
    background: CHART_OTHER_COLOR,
  },
];

/** The MFA enrollment partition, painted by bucket name rather than by row order. */
const mfaSegments: SpreadBarSegment[] = [
  {
    key: 'none',
    title: 'No factors enrolled — 2 (5%)',
    count: 2,
    background: MFA_ENROLLMENT_PAINT.none,
  },
  {
    key: 'single',
    title: 'One factor — 7 (18%)',
    count: 7,
    background: MFA_ENROLLMENT_PAINT.single,
  },
  {
    key: 'multiple',
    title: 'Two or more factors — 31 (78%)',
    count: 31,
    background: MFA_ENROLLMENT_PAINT.multiple,
  },
];

const selectEngineering = fn();
const selectSales = fn();
const selectOther = fn();

/** Three selectable segments. `Sales` holds the selection, and the folded tail cannot be picked. */
const selectableSegments: SpreadBarSegment[] = [
  {
    key: 'engineering',
    title: 'Engineering: 402 (44%)',
    count: 402,
    background: INDIGO_RAMP[0],
    label: 'Department: Engineering, 402 members',
    onSelect: selectEngineering,
    dimmed: true,
  },
  {
    key: 'sales',
    title: 'Sales: 288 (31%)',
    count: 288,
    background: INDIGO_RAMP[1],
    label: 'Department: Sales, 288 members',
    onSelect: selectSales,
  },
  {
    key: 'other',
    title: 'Other (14 values): 232 (25%)',
    count: 232,
    background: CHART_OTHER_COLOR,
    label: 'Department: Other (14 values), 232 members',
    onSelect: selectOther,
    dimmed: true,
    disabled: true,
  },
];

/** A distribution as one segmented bar, with the paint decided by the caller. */
const meta = {
  title: 'Components/Design system/SpreadBar',
  component: SpreadBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A distribution as a single segmented bar: each segment is sized by `count` through `flex-grow`, so any consistent unit works, and a one-member segment keeps a minimum width. The component owns the geometry only — which colour a segment takes is always the caller’s decision, from the theme chart palette.\n\n' +
          'With no selectable segment the bar is `aria-hidden` and its tooltips are pointer-only, so a caller that renders it **must** state the same distribution in words somewhere a screen reader reaches. The stories below do that in the caption under each bar.\n\n' +
          'A segment that carries `onSelect` and a `label` is a real button named by that label. A bar with one or more of those is exposed to assistive tech. `dimmed` recedes a segment while another holds the selection, and `disabled` keeps a bucket that cannot be picked in place but inert.',
      },
    },
  },
  argTypes: {
    segments: { description: 'The segments to draw, in order; empty renders nothing.' },
    className: { description: 'Layout classes only — never colour.' },
  },
  args: { segments: rampSegments },
  decorators: [
    (Story) => (
      <div className="w-72 space-y-1">
        <Story />
        <p className="text-xs text-neutral-600">
          The distribution this bar draws is stated in words by whichever card renders it.
        </p>
      </div>
    ),
  ],
} satisfies Meta<typeof SpreadBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Six segments from the sequential ramp, including a blank bucket and a folded tail. */
export const Default: Story = {};

/** A bucket-keyed palette: the same geometry, painted by what each bucket means. */
export const BucketKeyedPaint: Story = {
  args: { segments: mfaSegments },
};

/** One value holds everything: a single full-width segment. */
export const SingleSegment: Story = {
  args: { segments: [rampSegments[0]] },
};

/** A segment of one against a segment of hundreds still draws wide enough to see. */
export const TinySegment: Story = {
  args: {
    segments: [
      { key: 'bulk', title: 'Engineering — 999', count: 999, background: INDIGO_RAMP[0] },
      { key: 'sliver', title: 'Facilities — 1', count: 1, background: INDIGO_RAMP[3] },
    ],
  },
};

/** No segments at all: the bar renders nothing rather than an empty track posing as a reading. */
export const Empty: Story = {
  args: { segments: [] },
};

/** Every segment is a button named by its `label`; pressing one calls its `onSelect`. */
export const Selectable: Story = {
  args: { segments: selectableSegments },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Department: Sales, 288 members' }));
    await expect(selectSales).toHaveBeenCalledTimes(1);
    await expect(selectEngineering).not.toHaveBeenCalled();
  },
};

/** A disabled segment keeps its place and its name, and pressing it selects nothing. */
export const SelectableWithDisabledSegment: Story = {
  args: { segments: selectableSegments },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const other = canvas.getByRole('button', {
      name: 'Department: Other (14 values), 232 members',
    });
    await expect(other).toBeDisabled();
    await userEvent.click(other, { pointerEventsCheck: 0 });
    await expect(selectOther).not.toHaveBeenCalled();
  },
};
