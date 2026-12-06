import type { Meta, StoryObj } from '@storybook/react-vite';
import React from 'react';
import ErrorBoundary from './ErrorBoundary';

/** A component that throws during render, used to trigger the boundary's fallback UI. */
const Thrower: React.FC = () => {
  throw new Error('Simulated render failure for Storybook');
};

/** Trivial child rendered when nothing throws, to show the boundary passing through content. */
const Healthy: React.FC = () => (
  <div style={{ padding: 24 }}>Everything is fine — this is the guarded subtree.</div>
);

/**
 * Top-level error boundary: passes children through normally, or shows a
 * recoverable fallback (with expandable stack details) when a descendant throws.
 */
const meta = {
  title: 'Components/App screens/Sidepanel/ErrorBoundary',
  component: ErrorBoundary,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Top-level React error boundary for the side panel. Children pass through normally; when a descendant throws during render it logs via the shared logger and shows a recoverable fallback with expandable details, "Try Again" and a reload button ("Reload panel" unless `reloadLabel` says otherwise).',
      },
    },
  },
  argTypes: {
    children: { description: 'Subtree to render and guard against uncaught errors.' },
    reloadLabel: { description: 'The reload button label. Defaults to "Reload panel".' },
  },
  args: {
    children: <Healthy />,
  },
} satisfies Meta<typeof ErrorBoundary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No error — children render normally. */
export const Default: Story = {};

/**
 * A descendant throws during render, triggering the fallback UI. Excluded from the
 * Vitest runner (`!test`), which would surface the deliberate throw as an unhandled error.
 */
export const CaughtError: Story = {
  tags: ['!test'],
  args: {
    children: <Thrower />,
  },
};
