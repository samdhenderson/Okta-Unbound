import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PaletteRow from './PaletteRow';

/** One row in the ⌘K palette's result list. */
const meta = {
  title: 'Sidepanel/Palette/PaletteRow',
  component: PaletteRow,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          "One row in the ⌘K palette's result list — a section to jump to, or an entity to " +
          'open. Given an `href` the row renders as an `<a>`, otherwise as a `<button>`: ' +
          'never both, because a link nested inside the row button is a `nested-interactive` ' +
          'violation and a button wrapping a link is a control that does nothing.\n\n' +
          'The roving anchor lives in the list, not the row: exactly one row carries ' +
          '`tabIndex={0}` and every other carries `-1`, so the whole result list is one tab ' +
          'stop. The row takes the value it is told and a ref the list focuses.',
      },
    },
  },
  argTypes: {
    trailing: {
      control: false,
      description:
        'Right-edge mark naming where the row goes (`Groups ›`), or carrying its "Open in Okta" link.',
    },
    isCurrent: {
      description:
        'Whether this is the section the reader is already on; marks the row `aria-current="page"`.',
    },
    tabIndex: {
      description: 'The roving anchor: `0` on exactly one row in the list, `-1` on every other.',
    },
  },
  args: {
    icon: 'users',
    label: 'Groups',
    tabIndex: 0,
    onClick: fn(),
  },
} satisfies Meta<typeof PaletteRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A section row: glyph and label, nothing else to say. */
export const Default: Story = {};

/** Pressing the row activates it — the palette's cue to navigate and close. */
export const Activating: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Groups' }));
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

/** The section the reader is already on — tinted, marked, and named in words. */
export const Current: Story = {
  args: { label: 'Home', icon: 'home', isCurrent: true },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole('button');
    // The tint is not the signal — `aria-current` is what a screen reader hears.
    await expect(row).toHaveAttribute('aria-current', 'page');
  },
};

/** An entity row: the second line carries the one extra fact worth showing. */
export const WithSecondary: Story = {
  args: { label: 'Engineering', secondary: 'Everyone in the engineering org' },
};

/** An entity row that names its destination in its accessible name. */
export const WithTrailingMark: Story = {
  args: {
    label: 'Engineering',
    secondary: 'Everyone in the engineering org',
    trailing: 'Groups ›',
    ariaLabel: 'Engineering — open in Groups',
  },
  play: async ({ canvasElement }) => {
    // "Engineering" alone does not say where the row goes; the accessible name does.
    await expect(
      within(canvasElement).getByRole('button', { name: 'Engineering — open in Groups' }),
    ).toBeInTheDocument();
  },
};

/** Off the roving anchor: in the list, but not a tab stop. */
export const NotTheAnchor: Story = {
  args: { label: 'Rules', icon: 'bolt', tabIndex: -1 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button')).toHaveAttribute('tabindex', '-1');
  },
};

/** The unreachable case: the anchor replaces the button rather than nesting inside it. */
export const AsLink: Story = {
  args: {
    label: 'Engineering',
    secondary: 'All engineers',
    href: 'https://example.okta.com/admin/group/00gFAKE0000000000001',
    trailing: 'Okta ↗',
    ariaLabel: 'Engineering — open in Okta',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: 'Engineering — open in Okta' });

    // A new tab needs `noopener`: the Okta console must never get a handle on
    // the opener document.
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // Not a button wrapping a link, and not a link wrapping a button.
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

/** A long name and a long second line, at the panel's narrowest. */
export const Truncated: Story = {
  args: {
    label: 'Contractors — EMEA — Finance and Procurement (managed by IAM)',
    secondary: 'Sourced from the HR feed; membership is rule-driven and cannot be edited by hand',
    trailing: 'Groups ›',
  },
  decorators: [
    (Story) => (
      <div style={{ width: 360 }}>
        <Story />
      </div>
    ),
  ],
};
