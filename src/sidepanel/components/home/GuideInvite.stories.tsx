import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GuideInvite from './GuideInvite';

const meta = {
  title: 'Components/App screens/Home/GuideInvite',
  component: GuideInvite,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The first-run invitation on Home, above Spine: what Home is, and the way to the ' +
          'user guide. It stays until it is answered.',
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
    await expect(canvas.getByRole('region', { name: 'User guide invitation' })).toHaveTextContent(
      'Home lists what the panel can do in your Okta org, by kind.',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Open the user guide' }));
    await expect(args.onOpenGuide).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss' }));
    await expect(args.onDismiss).toHaveBeenCalled();
  },
};
