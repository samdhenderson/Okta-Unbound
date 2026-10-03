import type { Meta, StoryObj } from '@storybook/react-vite';
import Orb from './Orb';

const meta = {
  title: 'Home/Concierge/Orb',
  component: Orb,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The concierge’s mark. Decorative and hidden from assistive technology; it breathes ' +
          'only during the first-run greeting, and dims when no Okta tab is connected.',
      },
    },
  },
} satisfies Meta<typeof Orb>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At rest. */
export const Default: Story = {};

/** No Okta tab connected. */
export const Dim: Story = { args: { dim: true } };

/** Breathing, with motion on — the first-run greeting. No `play`: a showcase, not a test. */
export const Breathing: Story = { args: { breathing: true }, parameters: { motion: 'on' } };
