import type { Meta, StoryObj } from '@storybook/react-vite';
import CondensedBar from './CondensedBar';
import { Button } from '../shared';
import type { ActivityView } from '../../hooks/useActivityBar';

/** The activity bar's condensed line, for a panel too narrow to fit the full row. */
const meta = {
  title: 'Components/App screens/Sidepanel/Operations/CondensedBar',
  component: CondensedBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The condensed activity line: status, rate-limit headroom, and a ' +
          'processed/progress tally, with no lane bars. It is a separate tree from the full ' +
          'layout and is swapped rather than cross-faded, so the Cancel control and the ' +
          'bar’s `role="status"` live region are never mounted twice.',
      },
    },
  },
  argTypes: {
    view: { description: 'Merged, display-ready activity state.' },
    actions: {
      description:
        'The toggle + Cancel cluster, built by the bar so both trees share one instance shape.',
    },
  },
} satisfies Meta<typeof CondensedBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const base: ActivityView = {
  statusLabel: 'Ready',
  statusColorVar: 'var(--color-success)',
  busy: false,
  operationActive: false,
  current: 0,
  total: 0,
  percentage: 0,
  eta: null,
  opCompleted: 0,
  opActive: 0,
  opFailed: 0,
  queueLength: 0,
  activeRequests: 0,
  rateLimit: { remaining: 480, limit: 600, low: false },
  processed: 0,
  failed: 0,
  isCancelling: false,
  canCancel: false,
  buckets: [],
  lowThresholdPercent: 10,
  operations: [],
  now: 1_760_000_000_000,
};

const actions = (
  <Button variant="danger" size="xs" disabled>
    Cancel
  </Button>
);

/** Idle, with a running total of what the scheduler has processed. */
export const Idle: Story = {
  args: { view: { ...base, processed: 118, failed: 3 }, actions },
};

/** A named operation running: the tally is replaced by live progress. */
export const Running: Story = {
  args: {
    view: {
      ...base,
      statusLabel: 'Processing',
      statusColorVar: 'var(--color-info)',
      busy: true,
      operationActive: true,
      operationName: 'Removing members',
      current: 42,
      total: 120,
      opFailed: 1,
      canCancel: true,
    },
    actions: (
      <Button variant="danger" size="xs">
        Cancel
      </Button>
    ),
  },
};

/** Low headroom, called out in words as well as colour. */
export const LowHeadroom: Story = {
  args: {
    view: {
      ...base,
      statusLabel: 'Cooldown',
      statusColorVar: 'var(--color-danger)',
      busy: true,
      rateLimit: { remaining: 18, limit: 600, low: true },
      processed: 964,
    },
    actions,
  },
};
