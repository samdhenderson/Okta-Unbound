import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import CollapsibleSection from './CollapsibleSection';
import { Checkbox } from './index';

/** Bordered card whose header toggles the body open/closed. */
const meta = {
  title: 'Components/Design system/CollapsibleSection',
  component: CollapsibleSection,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Bordered card whose clickable header toggles its body open or closed. It owns its open state (uncontrolled, seeded by `defaultOpen`), and the header button carries `aria-expanded`/`aria-controls` for the body region.\n\n' +
          "The body animates via the shared `.disclose` grid wrapper, so children **stay mounted while collapsed** — held out of the tab order and the accessible tree with `inert`. Don't rely on collapsing to reset or unmount body state.",
      },
    },
  },
  argTypes: {
    title: { description: 'Header label.' },
    defaultOpen: { description: 'Whether the section starts expanded. Defaults to `true`.' },
    children: {
      description: 'Body content. Stays mounted (and `inert`) while the section is collapsed.',
    },
    itemCount: { description: 'Optional count rendered as a small badge next to the title.' },
  },
  args: {
    title: 'Advanced Filters',
    defaultOpen: true,
    children: <FilterOptions options={['Option A', 'Option B']} />,
  },
} satisfies Meta<typeof CollapsibleSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Body filler that holds real checkbox state, so the "children stay mounted while
 * collapsed" claim is something a reader can actually verify by ticking one and folding
 * the section.
 */
function FilterOptions({ options }: { options: readonly string[] }) {
  const [ticked, setTicked] = useState<readonly string[]>([]);
  return (
    <div className="flex flex-col gap-2">
      {options.map((option) => (
        <Checkbox
          key={option}
          label={option}
          checked={ticked.includes(option)}
          onChange={(next) =>
            setTicked((previous) =>
              next ? [...previous, option] : previous.filter((o) => o !== option),
            )
          }
        />
      ))}
    </div>
  );
}

/** Default (open). */
export const Default: Story = {};

/** Starts in closed state. */
export const Closed: Story = {
  args: { defaultOpen: false },
};

/** With item count badge. */
export const WithItemCount: Story = {
  args: { itemCount: 3 },
};

/** Zero count badge. */
export const WithZeroCount: Story = {
  args: { itemCount: 0 },
};

/**
 * Closed, with a summary line saying what the body holds; opening hides the
 * summary, because the body now says it.
 */
export const ClosedWithSummary: Story = {
  args: { defaultOpen: false, summary: '2 of 3 on: Option A, Option B' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('2 of 3 on: Option A, Option B')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: /Advanced Filters/ }));
    await expect(canvas.queryByText('2 of 3 on: Option A, Option B')).toBeNull();
  },
};

/** Controlled: `open` decides, and the header reports the request through `onOpenChange`. */
export const Controlled: Story = {
  args: { open: false, onOpenChange: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const header = canvas.getByRole('button', { name: /Advanced Filters/ });
    await userEvent.click(header);
    await expect(args.onOpenChange).toHaveBeenCalledWith(true);
    // Controlled: nothing changes until the owner passes `open`.
    await expect(header).toHaveAttribute('aria-expanded', 'false');
  },
};

/**
 * Operate the header, and prove the body stays mounted: a ticked box is still ticked
 * after a fold and an unfold.
 */
export const TogglingTheSection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const header = canvas.getByRole('button', { name: /Advanced Filters/ });
    await expect(header).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(canvas.getByLabelText('Option A'));
    await expect(canvas.getByLabelText('Option A')).toBeChecked();

    await userEvent.click(header);
    await expect(header).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(header);
    await expect(header).toHaveAttribute('aria-expanded', 'true');
    // Collapsing does not unmount, so the tick survives.
    await expect(canvas.getByLabelText('Option A')).toBeChecked();
  },
};

/**
 * Motion showcase — click the header to watch the body's height animate and the chevron
 * rotate. Every other story runs with motion suppressed, and this one carries no `play`,
 * which would race the animation.
 */
export const MotionShowcase: Story = {
  parameters: { motion: 'on' },
  args: {
    title: 'Advanced Filters',
    defaultOpen: false,
    itemCount: 2,
  },
};

/** With longer content. */
export const WithLongContent: Story = {
  args: {
    title: 'Permissions',
    children: (
      <FilterOptions
        options={['View users', 'Edit users', 'Delete users', 'Manage groups', 'View reports']}
      />
    ),
  },
};
