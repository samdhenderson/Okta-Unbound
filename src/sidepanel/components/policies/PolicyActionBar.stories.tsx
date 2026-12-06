/**
 * @module sidepanel/components/policies/PolicyActionBar.stories
 * @description The policy rung's strip — empty by declaration on a read-only rung,
 * so nothing is drawn.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import PolicyActionBar from './PolicyActionBar';

const meta = {
  title: 'Components/App screens/Policies/PolicyActionBar',
  component: PolicyActionBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The policy rung wraps the shared ActionBar like every detail rung. It declares no ' +
          'verb — the tab is read-only, and the module doc enumerates each candidate and why ' +
          'it fails — so it renders nothing rather than a band of padding.',
      },
    },
  },
  args: { policyName: 'Any two factors' },
} satisfies Meta<typeof PolicyActionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Renders nothing. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-testid="policy-action-bar"]')).toBeNull();
  },
};
