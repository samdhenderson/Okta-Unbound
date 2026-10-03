import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import GatheredChip from './GatheredChip';
import { StoryChipMark } from './StoryPlaceholders';

/** The offer after its countdown: a pill that widens to "name · Show here". */
const meta = {
  title: 'Sidepanel/PanelTop/GatheredChip',
  component: GatheredChip,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A 24px pill showing only its mark at rest. Pointer or focus widens it to ' +
          '"**name** · Show here"; on touch the first tap widens it and the second acts. The ' +
          'full phrase is the accessible name in every state.\n\n' +
          'A primary disc stands in for the 16px key mark here.',
      },
    },
  },
  argTypes: {
    open: { description: 'Whether the chip is present; closed, it shrinks to nothing.' },
    name: { description: 'The Okta tab’s entity name.' },
    onShowHere: { description: 'Open the offered entity in the panel.' },
    mark: { description: 'A 16px mark at the leading edge.' },
  },
  args: {
    open: true,
    name: 'Sales-EMEA',
    onShowHere: fn(),
    mark: <StoryChipMark />,
  },
} satisfies Meta<typeof GatheredChip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At rest: just the mark. Hover or focus it to widen. */
export const Default: Story = {};

/** Gone — the countdown has not run out, or the offer was taken. */
export const Closed: Story = { args: { open: false } };
