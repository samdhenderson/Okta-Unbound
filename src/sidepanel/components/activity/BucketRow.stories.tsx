import type { Meta, StoryObj } from '@storybook/react-vite';
import BucketRow from './BucketRow';
import type { BucketState } from '@/shared/scheduler/types';

/**
 * One lane of the activity bar's bucket rack. Okta enforces quotas per endpoint
 * family, so every family gets the same lane geometry: a label line naming the
 * family and its counts, above a track drawn against that family's remaining budget.
 */
const meta = {
  title: 'Components/App screens/Sidepanel/Operations/BucketRow',
  component: BucketRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'One lane of the bucket rack. The track is the budget, not the shape of the work: its denominator is `remaining`, running requests fill solid, queued and planned work continues dashed, and the pale tail is the headroom left once this work drains. Declared work past the remaining budget saturates the track and removes the tail.\n\n' +
          'A lane with no denominator never invents one — a remembered bucket draws an empty track and says **at rest**, and a bucket Okta has not reported on draws a faint hatch and states only its counts. Every magnitude drawn is also stated in words, nothing depends on hue, and every pattern is static.',
      },
    },
  },
  argTypes: {
    bucket: { description: 'The bucket state as published by the scheduler.' },
    lowThresholdPercent: {
      description: 'The org-learned percentage at which the scheduler backs off.',
    },
    now: { description: 'Shared clock tick in epoch ms, so every countdown in the bar agrees.' },
  },
} satisfies Meta<typeof BucketRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Frozen so countdown stories do not drift between runs. */
const NOW = 1_760_000_000_000;

function bucket(overrides: Partial<BucketState> & { bucket: string }): BucketState {
  return {
    limit: 600,
    remaining: 600,
    resetAt: NOW + 60_000,
    queued: 0,
    active: 0,
    planned: 0,
    gatedUntil: null,
    lastActiveAt: null,
    ...overrides,
  };
}

/** Full headroom, nothing happening. */
export const Healthy: Story = {
  args: {
    bucket: bucket({ bucket: '/api/v1/groups' }),
    lowThresholdPercent: 10,
    now: NOW,
  },
};

/** Work declared but not yet enqueued, drawn as a dashed claim on the remaining budget. */
export const PlannedWork: Story = {
  args: {
    bucket: bucket({ bucket: '/api/v1/users', remaining: 380, planned: 812 }),
    lowThresholdPercent: 10,
    now: NOW,
  },
};

/** Running, queued and planned at once — solid, then dashed, then the pale tail. */
export const FullPipeline: Story = {
  args: {
    bucket: bucket({
      bucket: '/api/v1/users',
      remaining: 288,
      active: 4,
      queued: 26,
      planned: 300,
    }),
    lowThresholdPercent: 10,
    now: NOW,
  },
};

/** Below the org's warning threshold — the row colours at the scheduler's line. */
export const LowHeadroom: Story = {
  args: {
    bucket: bucket({ bucket: '/api/v1/apps', limit: 300, remaining: 27, queued: 12, planned: 96 }),
    lowThresholdPercent: 10,
    now: NOW,
  },
};

/** Gated: the countdown is to the moment this bucket's own gate lifts. */
export const Cooling: Story = {
  args: {
    bucket: bucket({
      bucket: '/api/v1/users',
      limit: 600,
      remaining: 18,
      queued: 40,
      planned: 500,
      gatedUntil: NOW + 24_000,
    }),
    lowThresholdPercent: 10,
    now: NOW,
  },
};

/** 240 requests queued against 60 remaining: the track saturates and the tail is gone. */
export const WorkExceedsBudget: Story = {
  args: {
    bucket: bucket({ bucket: '/api/v1/users', limit: 600, remaining: 60, active: 4, queued: 240 }),
    lowThresholdPercent: 10,
    now: NOW,
  },
};

/** Remembered after its work drained: an empty lane, the words “at rest”, and no budget figure. */
export const AtRest: Story = {
  args: {
    bucket: bucket({
      bucket: '/api/v1/users',
      limit: null,
      remaining: null,
      resetAt: null,
      lastActiveAt: NOW - 125_000,
    }),
    lowThresholdPercent: 10,
    now: NOW,
  },
};

/** The same lane after a service-worker eviction: `lastActiveAt` is `null`, so no timestamp is fabricated. */
export const AtRestWorkerEvicted: Story = {
  args: {
    bucket: bucket({
      bucket: '/api/v1/users',
      limit: null,
      remaining: null,
      resetAt: null,
    }),
    lowThresholdPercent: 10,
    now: NOW,
  },
};

/** No headers for this family, so no denominator and no scale — a faint hatch and the counts in words. */
export const NotReported: Story = {
  args: {
    bucket: bucket({
      bucket: '/api/v1/meta',
      limit: null,
      remaining: null,
      resetAt: null,
      planned: 2,
    }),
    lowThresholdPercent: 10,
    now: NOW,
  },
};
