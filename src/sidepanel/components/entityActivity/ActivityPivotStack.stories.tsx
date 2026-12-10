import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import ActivityPivotStack from './ActivityPivotStack';
import { Button } from '../shared';
import { MARCUS, readActivityOf } from './entityActivity.fixtures';

/**
 * The investigation stack over an Activity pane: a pivot opens a view on top,
 * which takes focus; Back returns focus to the control that opened it.
 */
const meta = {
  title: 'Components/App screens/Activity/ActivityPivotStack',
  component: ActivityPivotStack,
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: {
    rootLabel: 'Priya Natarajan',
    readActivity: fn(readActivityOf([])),
    connected: true,
    isActive: true,
    children: (onPivot) => (
      <Button
        variant="secondary"
        size="sm"
        onClick={() =>
          onPivot({ by: 'actor', id: MARCUS.id, label: MARCUS.displayName, actorType: 'User' })
        }
      >
        Everything by Marcus Lee
      </Button>
    ),
  },
} satisfies Meta<typeof ActivityPivotStack>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opening a view moves focus into it; Back hands focus to the opener. */
export const FocusFollowsTheStack: Story = {
  play: async ({ canvas }) => {
    const opener = canvas.getByRole('button', { name: 'Everything by Marcus Lee' });
    await userEvent.click(opener);
    const back = await canvas.findByRole('button', { name: 'Back to Priya Natarajan' });
    await waitFor(() => expect(back.closest('[tabindex="-1"]')).toHaveFocus());
    await userEvent.click(back);
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Everything by Marcus Lee' })).toHaveFocus(),
    );
  },
};

/** A pushed level is a named group, named by its heading. */
export const LevelIsNamed: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Everything by Marcus Lee' }));
    await expect(await canvas.findByRole('group', { name: "Marcus Lee's events" })).toBeVisible();
  },
};
