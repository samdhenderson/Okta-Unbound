import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import RuleDefinitionChange from './RuleDefinitionChange';
import type { RuleDefinitionState } from '../../shared/undoTypes';

const before: RuleDefinitionState = {
  name: 'Engineers by department',
  groupIds: ['00gFAKE0000000000001', '00gFAKE0000000000002'],
  expression: 'user.department=="Engineering"',
};

const after: RuleDefinitionState = {
  name: 'Engineering — all',
  groupIds: ['00gFAKE0000000000001', '00gFAKE0000000000003', '00gFAKE0000000000004'],
  expression: 'user.department=="Engineering" OR user.title=="Engineer"',
};

/** The change between two moments of one rule's definition. */
const meta = {
  title: 'Components/App screens/History/Undo/RuleDefinitionChange',
  component: RuleDefinitionChange,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          "What a rule condition edit changed — the name and target groups when they moved, and the condition always. Used by the action history's row (`edit`) and its undo confirmation (`restore`).\n\n" +
          'Target groups print as counts because the history keeps group ids, not names.',
      },
    },
  },
  decorators: [
    (Story: () => React.ReactElement) => (
      <div className="bg-canvas p-4">
        <Story />
      </div>
    ),
  ],
  args: { from: before, to: after, direction: 'edit' },
  argTypes: {
    from: { description: 'The earlier side of the change.' },
    to: { description: 'The later side of the change.' },
    direction: {
      description: '`edit` labels the sides Before/After; `restore` labels them for an undo.',
      control: 'inline-radio',
      options: ['edit', 'restore'],
    },
  },
} satisfies Meta<typeof RuleDefinitionChange>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Renamed, regrouped, and a new condition: every part listed. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Name')).toBeVisible();
    await expect(canvas.getByText(/2 added, 1 removed/)).toBeVisible();
    await expect(canvas.getByText('Condition — Before')).toBeVisible();
    await expect(canvas.getByText('Condition — After')).toBeVisible();
  },
};

/** The same change read as an undo: what the edit set, and what goes back. */
export const Restore: Story = {
  args: { from: after, to: before, direction: 'restore' },
};

/** Only the name moved: the condition prints once, marked unchanged. */
export const ConditionUnchanged: Story = {
  args: { to: { ...before, name: 'Engineering' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Condition (unchanged)')).toBeVisible();
    await expect(canvas.queryByText('Target groups')).toBeNull();
  },
};

/** The 360px floor, where a long condition has to wrap. */
export const Compact: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
