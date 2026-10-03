import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GuideInvite from './GuideInvite';

const meta = {
  title: 'Home/Concierge/GuideInvite',
  component: GuideInvite,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The welcome a new reader sees on Home: an invitation to the user guide that stays ' +
          'until it is answered.',
      },
    },
  },
  args: { onOpenGuide: fn(), onDismiss: fn() },
} satisfies Meta<typeof GuideInvite>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Both answers. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Open the user guide' }));
    await expect(args.onOpenGuide).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss' }));
    await expect(args.onDismiss).toHaveBeenCalled();
  },
};
