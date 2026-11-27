import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import LaunchpadGoTo from './LaunchpadGoTo';
import { LAUNCHPAD_SECTIONS } from './launchpadModel';
import { TAB_DEFS } from '../../tabs';

/** The launchpad's Go to tiles, outside the menu. */
const meta = {
  title: 'Sidepanel/PanelTop/LaunchpadGoTo',
  component: LaunchpadGoTo,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'One square tile per section, in balanced rows: the grid takes the fewest rows the ' +
          'width allows and spreads the sections evenly over them, centring a short last row. ' +
          'A shared highlight rests under the section on screen and slides to the tile under ' +
          'the pointer or focus; a glow follows the pointer along the edges.\n\n' +
          'The tiles are `menuitem`s for the launchpad’s `role="menu"`, which moves focus ' +
          'between them, so they sit in a menu frame here.',
      },
    },
  },
  decorators: [
    (Story, { parameters }) => (
      // The launchpad's column: at a 360px panel, the panel less the Menu button column and padding.
      <div
        role="menu"
        aria-label="Go to"
        className="bg-white p-1"
        style={{ width: (parameters.columnWidth as number | undefined) ?? 290 }}
      >
        <Story />
      </div>
    ),
  ],
  argTypes: {
    sections: { description: 'The sections, in display order.' },
    currentSection: { description: 'The section on screen: the highlight’s resting place.' },
    onSelect: { description: 'Go to a section; already wrapped to close the menu.' },
  },
  args: {
    sections: LAUNCHPAD_SECTIONS,
    currentSection: 'groups',
    onSelect: fn(),
  },
} satisfies Meta<typeof LaunchpadGoTo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every section in this build, at a 360px panel: four fit a row, so eight lay out 4 + 4. */
export const AllSections: Story = {};

/** Seven sections: 4 + 3, the shorter row centred. */
export const SevenSections: Story = {
  args: { sections: LAUNCHPAD_SECTIONS.slice(0, 7), currentSection: 'home' },
};

/** Nine, with Selection standing in for a section added later: 3 + 3 + 3, never 4 + 4 + 1. */
export const NineSections: Story = {
  args: { sections: TAB_DEFS, currentSection: 'users' },
};

/** Nine in a wider panel: five fit a row, so they lay out 5 + 4. */
export const NineSectionsWide: Story = {
  args: { sections: TAB_DEFS, currentSection: 'users' },
  parameters: { columnWidth: 340 },
};
