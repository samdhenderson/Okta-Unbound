import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SlotPill from './SlotPill';

const meta = {
  title: 'Home/Ask/SlotPill',
  component: SlotPill,
  tags: ['autodocs'],
  // The tray renders the picker region a pill names; a stand-in keeps that reference real here.
  decorators: [
    (Story) => (
      <>
        <Story />
        <div id="picker" />
      </>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'One hole in an Ask sentence. Empty, it is dashed and reads its placeholder; filled, it ' +
          'carries a kind-tinted monogram and the value’s name. The control is a `StretchedButton`, ' +
          'which reports the open picker as `aria-expanded`.',
      },
    },
  },
  args: {
    kind: 'user',
    placeholder: 'someone',
    active: false,
    pickerId: 'picker',
    onToggle: fn(),
  },
} satisfies Meta<typeof SlotPill>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An empty slot, waiting for the reader. */
export const Empty: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: /Choose user/ });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    await expect(args.onToggle).toHaveBeenCalledTimes(1);
  },
};

/** An empty slot with its picker open: primary dashes and a caret. */
export const EmptyActive: Story = {
  args: { active: true },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: /Choose user/ });
    await expect(button).toHaveAttribute('aria-expanded', 'true');
  },
};

/** A filled user slot. */
export const FilledUser: Story = {
  args: { value: { kind: 'user', id: '00uFAKE0000000000001', name: 'Joe Park' } },
};

/** A filled app slot — square monogram, warning tint. */
export const FilledApp: Story = {
  args: {
    kind: 'app',
    placeholder: 'an app',
    value: { kind: 'app', id: '0oaFAKE0000000000001', name: 'Salesforce' },
  },
};
