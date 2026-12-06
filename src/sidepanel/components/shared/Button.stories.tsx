import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import Button from './Button';
import Icon from './Icon';

/**
 * The primary text button primitive — five variants, four sizes, optional
 * icon/loading/badge. Prefer this over a hand-rolled `<button>`.
 */
const meta = {
  title: 'Components/Design system/Button',
  component: Button,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The primary text button primitive — the default choice for any clickable CTA.\n\n' +
          'Five variants (`primary | secondary | danger | ghost | success`) and four sizes (`xs | sm | md | lg`), with an optional leading/trailing icon, loading spinner, trailing count badge, and full-width layout. Disabled and loading both block interaction. For icon-only affordances use `IconButton`; for filter toggles use `FilterPill`.',
      },
    },
  },
  argTypes: {
    children: { description: 'Button label content.' },
    variant: {
      description:
        'Visual treatment; `secondary` is the default and `primary` is the page call to action.',
    },
    size: {
      description:
        'Size scale (`xs` ≈ 24px, `sm` ≈ 36px, `md` ≈ 40px, `lg` ≈ 56px); defaults to `md`.',
    },
    icon: {
      description: 'Optional icon glyph rendered alongside the label (hidden while `loading`).',
    },
    iconPosition: { description: 'Which side of the label the icon sits on. Defaults to `left`.' },
    disabled: { description: 'Disables the button.' },
    loading: {
      description: 'Shows a spinner and disables the button while an action is in flight.',
    },
    onClick: { description: 'Click handler.' },
    type: { description: 'Native button type. Defaults to `button` (does not submit forms).' },
    className: { description: 'Extra classes merged onto the button.' },
    fullWidth: { description: 'Stretch to fill the container width.' },
    badge: {
      description: 'Optional count/badge pill rendered at the trailing edge (e.g. unread count).',
    },
    title: { description: 'Native `title` tooltip.' },
  },
  args: {
    children: 'Add group',
    onClick: fn(),
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Default (secondary) treatment. */
export const Default: Story = {};

/** The high-emphasis call to action. */
export const Primary: Story = {
  args: { variant: 'primary', icon: 'plus' },
};

/** Destructive action styling. */
export const Danger: Story = {
  args: { variant: 'danger', children: 'Remove members' },
};

/** Low-emphasis, chromeless — but still a box, with its size's horizontal padding. */
export const Ghost: Story = {
  args: { variant: 'ghost' },
};

/**
 * `link` is the other chromeless treatment, and not a box at all: no horizontal padding,
 * so its first glyph lines up with the box edges above and below it. It is still a real
 * `<button>` — never use it to make a verb quieter.
 */
export const Link: Story = {
  args: { variant: 'link', size: 'xs', children: 'Select all (245)' },
};

/** Disabled, a `link` loses its colour and its underline rather than greying a box. */
export const LinkDisabled: Story = {
  args: { variant: 'link', size: 'xs', children: 'Select all (245)', disabled: true },
};

/** Disabled state — the click never reaches the handler. */
export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add group' }));
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};

/** Spinner shown while an action is in flight, which also blocks the click. */
export const Loading: Story = {
  args: { variant: 'primary', loading: true },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add group' }));
    await expect(args.onClick).not.toHaveBeenCalled();
    // The spinner is decorative: it neither renames the button nor adds a live region.
    await expect(canvas.queryByRole('status')).not.toBeInTheDocument();
  },
};

/**
 * `unavailableReason` stands the button down as `aria-disabled` rather than natively
 * `disabled`: Tab still lands on it, the sentence is its accessible description, and
 * the click is suppressed. For a control that must say why it is unavailable.
 */
export const UnavailableWithReason: Story = {
  args: {
    variant: 'primary',
    unavailableReason: 'No groups match the current filter, so there is nothing to export',
  },
  play: async ({ args, canvas, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Add group' });

    // Reachable by Tab, which a native `disabled` button is not.
    await userEvent.tab();
    await expect(button).toHaveFocus();

    // And it says why, to assistive tech.
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toHaveAccessibleDescription(
      'No groups match the current filter, so there is nothing to export',
    );

    // Focusable, not operable: neither a click nor the keyboard fires the handler.
    await userEvent.click(button);
    await userEvent.keyboard('{Enter}');
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};

/** A stood-down submit button submits nothing: `aria-disabled` alone would not stop the form. */
export const UnavailableSubmit: Story = {
  args: { variant: 'primary', type: 'submit', unavailableReason: 'Nothing to save yet' },
  render: (args) => {
    const onSubmit = args.onClick;
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit?.();
        }}
      >
        <Button {...args} onClick={undefined} />
      </form>
    );
  },
  play: async ({ args, canvas, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Add group' });
    await userEvent.click(button);
    button.focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};

/** An enabled button reports the press once per click. */
export const Clicked: Story = {
  args: { variant: 'primary' },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add group' }));
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

/** Trailing count badge. */
export const WithBadge: Story = {
  args: { variant: 'primary', badge: '3' },
};

/** Hover state (forced via the pseudo-states addon). */
export const Hover: Story = {
  args: { variant: 'primary' },
  parameters: { pseudo: { hover: true } },
};

/** Focus-visible state (forced via the pseudo-states addon). */
export const Focus: Story = {
  args: { variant: 'primary' },
  parameters: { pseudo: { focusVisible: true } },
};

/** Pressed state (forced via the pseudo-states addon): `.press`'s depress plus a darker background step beyond hover. */
export const Pressed: Story = {
  args: { variant: 'primary' },
  parameters: { pseudo: { active: true } },
};

/** The four size steps side by side. `xs` (24px) is for furniture around a list, never a page's own verb. */
export const Sizes: Story = {
  render: (args) => (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <Button {...args} size="xs">
        Extra small
      </Button>
      <Button {...args} size="sm">
        Small
      </Button>
      <Button {...args} size="md">
        Medium
      </Button>
      <Button {...args} size="lg">
        Large
      </Button>
    </div>
  ),
  args: { variant: 'primary' },
};

/** A labelled disclosure trigger: `expanded` + `controls` put `aria-expanded`/`aria-controls` on the button. */
export const Disclosure: Story = {
  render: (args) => (
    <div>
      <Button {...args} expanded controls="button-disclosure-region" icon="minus">
        Manage
      </Button>
      <div
        id="button-disclosure-region"
        className="mt-2 rounded-md border border-neutral-200 bg-white px-4 py-3 text-sm text-neutral-700"
      >
        The region this button shows and hides.
      </div>
    </div>
  ),
  args: { variant: 'ghost', size: 'sm' },
};

/**
 * A label plus an element child — the shape a rotating disclosure chevron needs, since the
 * `icon` prop renders its own `Icon` and cannot carry the open state's `rotate-90`.
 */
export const LabelWithElementChild: Story = {
  render: (args) => (
    <div className="w-48">
      <Button {...args} expanded controls="button-element-child-region">
        Rules that use this group
        <Icon type="chevron-right" size="sm" className="rotate-90" />
      </Button>
      <div id="button-element-child-region" className="sr-only">
        The region this button shows and hides.
      </div>
    </div>
  ),
  args: { variant: 'ghost', size: 'xs' },
};
