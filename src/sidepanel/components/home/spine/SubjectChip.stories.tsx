import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SubjectChip from './SubjectChip';

const ADA = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Ada Lovelace' };
const ENG = { kind: 'group' as const, id: '00gFAKE0000000000001', name: 'Engineering' };

/** The chip in a spine foot's first unit. */
const meta = {
  title: 'Components/App screens/Home/Spine/SubjectChip',
  component: SubjectChip,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The Okta tab’s entity in Spine’s foot: the kind’s glyph over “Okta tab”, dashed. In ' +
          'use it fills and shows the subject’s first word; a dot says the Okta tab moved. It ' +
          'sits absolutely in the foot, so it takes no layout space.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="relative h-14 w-15 border-r border-neutral-200 bg-neutral-50">
        <Story />
      </div>
    ),
  ],
  args: {
    state: { mode: 'offer', entity: ADA },
    expanded: false,
    onToggle: fn(),
    buttonRef: () => {},
  },
} satisfies Meta<typeof SubjectChip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At rest: the Okta tab is on a user. "Okta tab" fits whole. */
export const Offer: Story = {
  play: async ({ args, canvasElement }) => {
    const chip = within(canvasElement).getByRole('button', {
      name: 'Okta tab is on user Ada Lovelace. Show options',
    });
    await expect(chip).toHaveTextContent('Okta tab');
    await expect(chip).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(chip).not.toHaveAttribute('aria-controls');
    await userEvent.click(chip);
    await expect(args.onToggle).toHaveBeenCalled();
  },
};

/** A group in use: the chip fills and shows its first word. */
export const InUse: Story = {
  args: { state: { mode: 'used', subject: ENG, moved: false } },
};

/** In use, and the Okta tab has since moved to another entity. */
export const Moved: Story = {
  args: { state: { mode: 'used', subject: ADA, moved: true } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', {
        name: 'Subject in use: Ada Lovelace, user. Show options. The Okta tab moved',
      }),
    ).toHaveTextContent('Ada');
  },
};

/** A long first word ends in an ellipsis only when it does not fit. */
export const LongName: Story = {
  args: {
    state: {
      mode: 'used',
      subject: { ...ADA, name: 'Bartholomew Featherstonehaugh-Smythe' },
      moved: false,
    },
  },
};
