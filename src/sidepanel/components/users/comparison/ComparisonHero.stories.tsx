import type { Meta, StoryObj } from '@storybook/react-vite';
import ComparisonHero from './ComparisonHero';
import { mockUsers } from '../../../../test/mocks/fixtures';

const contextUser = mockUsers[0];
const comparedUser = mockUsers[1];

/** Compact header naming both users, with their overall Jaccard match as an overlap bar. */
const meta = {
  title: 'Components/App screens/Users/Comparison/ComparisonHero',
  component: ComparisonHero,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Compact header naming both users, with their overall Jaccard match as a tone-coded overlap bar.\n\n' +
          'When the percentage covers less than everything, pass `scopeNote` so the label states what it covers rather than implying a whole-account figure.',
      },
    },
  },
  args: {
    contextUser,
    comparedUser,
    contextName: 'First1 Last1',
    comparedName: 'First2 Last2',
    similarity: 62,
    isLoading: false,
  },
  argTypes: {
    contextUser: { description: 'The context user (left side).' },
    comparedUser: { description: 'The compared user (right side).' },
    contextName: { description: 'Display name for the context user.' },
    comparedName: { description: 'Display name for the compared user.' },
    similarity: {
      description:
        'Overall similarity as a whole percent (0–100), shown as the label and the bar fill.',
    },
    scopeNote: {
      description:
        'What the percentage covers, when that is less than everything — e.g. "groups only" while the app half could not be read. Appended to the `Match` label.',
    },
    isLoading: {
      description: 'When true, renders placeholder glyphs instead of the match percentage.',
    },
  },
} satisfies Meta<typeof ComparisonHero>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Default hero with a mid-range match percentage. */
export const Default: Story = {};

/** High overlap (≥75%) renders the percentage and bar in success color. */
export const HighMatch: Story = {
  args: { similarity: 92 },
};

/** Low overlap renders the percentage and bar in neutral color. */
export const LowMatch: Story = {
  args: { similarity: 8 },
};

/** A partial comparison: the app assignments could not be read, so the label says the figure covers groups only. */
export const ScopedToGroups: Story = {
  args: { similarity: 25, scopeNote: 'groups only' },
};

/** Loading state shows placeholder glyphs instead of the computed percentage. */
export const Loading: Story = {
  args: { isLoading: true },
};

/** Long display names truncate within each side without breaking layout. */
export const LongNames: Story = {
  args: {
    contextName: 'Alexandria Fitzgerald-Montgomery-Whitcombe',
    comparedName: 'Bartholomew Christopherson-Van Der Berg',
  },
};
