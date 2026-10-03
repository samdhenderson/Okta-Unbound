import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import HandoffFold from './HandoffFold';

/** The Okta-tab offer, folded down over the address field. */
const meta = {
  title: 'Sidepanel/PanelTop/HandoffFold',
  component: HandoffFold,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Swings down from its top edge to cover the address field exactly, so nothing below ' +
          'it moves. Holding it with the pointer or focus pauses the countdown, and the lead ' +
          'line says so. Closed, it is inert.\n\n' +
          'Here it sits over a 44px stand-in for the field, inside the 600px perspective the ' +
          'panel top supplies.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="relative min-h-11 perspective-[600px]">
        <div className="min-h-11 rounded-md border border-neutral-200 bg-neutral-50" />
        <Story />
      </div>
    ),
  ],
  argTypes: {
    open: { description: 'Whether the fold is down.' },
    name: { description: 'The Okta tab’s entity name.' },
    paused: { description: 'The countdown is held; the lead line says so.' },
    onShowHere: { description: 'Open the offered entity in the panel.' },
    onHoverChange: { description: 'Reports whether the fold is held by pointer or focus.' },
  },
  args: {
    open: true,
    name: 'Sales-EMEA',
    paused: false,
    onShowHere: fn(),
    onHoverChange: fn(),
  },
} satisfies Meta<typeof HandoffFold>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Folded down, counting. */
export const Default: Story = {};

/** Held: the countdown is paused. */
export const Paused: Story = { args: { paused: true } };

/** Folded away — the field shows through. */
export const Closed: Story = { args: { open: false } };
