import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import Dock from './Dock';
import { CHAPTERS } from '../chapters';
import '../guide.css';

/**
 * The contents as a dock: one row per chapter with the glyph the panel's rail
 * gives that section, the current one marked. Wide, it is a white sidebar the
 * full height of the window, closed by one rule, the shape the Okta admin
 * console's own nav has; narrow, a strip along the bottom edge with the names
 * on hover or focus.
 */
const meta = {
  title: 'Guide/Shell/Dock',
  component: Dock,
  parameters: { layout: 'fullscreen' },
  args: { chapter: 'groups' },
  decorators: [
    (Story) => (
      <div className="flex min-h-screen bg-canvas">
        <div className="lg:h-screen lg:w-72 lg:shrink-0">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof Dock>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The current chapter is marked and every chapter is reachable by name. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nav = canvas.getByRole('navigation', { name: 'Contents' });
    const current = within(nav).getByRole('link', { name: 'Groups' });
    await expect(current).toHaveAttribute('aria-current', 'page');
    // One row per chapter, and the source link at the foot.
    await expect(within(nav).getAllByRole('link')).toHaveLength(CHAPTERS.length + 1);
    await expect(within(nav).getByRole('link', { name: 'Rules' })).toHaveAttribute(
      'href',
      '#/rules',
    );
  },
};

/** Tabbing into the dock opens every label. */
export const Focused: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nav = canvas.getByRole('navigation', { name: 'Contents' });
    await userEvent.tab();
    await expect(within(nav).getByRole('link', { name: 'Welcome' })).toHaveFocus();
  },
};
