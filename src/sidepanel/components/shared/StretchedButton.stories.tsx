import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import StretchedButton from './StretchedButton';
import IconButton from './IconButton';
import Checkbox from './Checkbox';
import Icon from '../shared/Icon';

/** Invisible full-bleed button that makes an enclosing card or row activatable. */
const meta = {
  title: 'Components/Design system/StretchedButton',
  component: StretchedButton,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The "stretched link" pattern as a real `<button>`: an empty, absolutely-positioned button covering its positioned ancestor, so clicking anywhere on a card activates it without a `role="button"` div or a card wrapped in a button.\n\n' +
          '**Layout contract:** the click target must be `relative`, and the card’s own controls `relative z-10` or they sit under the overlay. Every card in a list shares one label, so pass `describedBy` pointing at the element that names this card.',
      },
    },
  },
  argTypes: {
    label: { description: 'Accessible name — required, since the button has no visible content.' },
    onClick: { description: 'Activation handler.' },
    describedBy: {
      description: '`id` of the element that names this specific card (usually its title).',
    },
    title: { description: 'Tooltip text; defaults to `label`.' },
    disabled: { description: 'Disables activation.' },
    checked: {
      description:
        'Makes the overlay one choice in a set: `role="radio"` with this as `aria-checked`. Omit for a card that navigates.',
    },
    className: { description: 'Extra classes merged after the base positioning classes.' },
    onIntent: {
      description:
        'Called once when a pointer rests on the card, or focus lands on it, for the intent dwell; leaving first cancels it. For prefetching what `onClick` opens.',
    },
  },
  args: {
    label: 'View group details',
    onClick: fn(),
  },
} satisfies Meta<typeof StretchedButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * On its own the button is invisible, so it is only meaningful in context: this
 * is the group-row shape it was built for — a checkbox and an icon button lifted
 * above the overlay, with everything else plain content.
 */
export const Default: Story = {
  render: (args) => (
    <div className="relative w-80 rounded-md border border-neutral-200 bg-white px-3 py-2">
      <StretchedButton {...args} describedBy="stretched-demo-name" />
      <div className="flex items-center gap-2">
        <span className="relative z-10">
          <Checkbox checked={false} onChange={fn()} aria-label="Select Engineering" />
        </span>
        <h3 id="stretched-demo-name" className="text-sm font-semibold text-neutral-900">
          Engineering
        </h3>
        <span className="relative z-10 ml-auto">
          <IconButton label="Expand" size="sm">
            <Icon type="chevron-right" size="sm" />
          </IconButton>
        </span>
      </div>
      <p className="mt-0.5 text-xs text-neutral-600">
        Click anywhere on the card — except the two controls — to activate.
      </p>
    </div>
  ),
};

/**
 * Focus-visible state (forced via the pseudo-states addon): the overlay draws its
 * focus ring around the whole card, so a keyboard user can see what they are on.
 */
export const Focus: Story = {
  ...Default,
  parameters: { pseudo: { focusVisible: true } },
};

/** Disabled — the card is inert, but its own controls still work. */
export const Disabled: Story = {
  ...Default,
  args: { disabled: true },
};

/**
 * Pressed state (forced via the pseudo-states addon): the overlay paints nothing at rest,
 * so `:active` washes the whole card rather than using the `.press` transform, which on an
 * invisible box would be a no-op.
 */
export const Pressed: Story = {
  ...Default,
  parameters: { pseudo: { active: true } },
};

/**
 * The overlay takes the click for the card, and the controls lifted above it keep their
 * own: ticking the checkbox never activates the row.
 */
export const ActivatingTheCard: Story = {
  ...Default,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole('checkbox', { name: 'Select Engineering' }));
    await expect(args.onClick).not.toHaveBeenCalled();

    await userEvent.click(canvas.getByRole('button', { name: 'View group details' }));
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

/**
 * The card as one **choice** in a set — the shape the Duplicates rung uses to
 * pick the kept rule. The overlay is a `radio` inside a `radiogroup`, and the
 * card's own **View** stays a separate control above it.
 */
export const AsAChoice: Story = {
  args: { label: 'Keep', onClick: fn() },
  render: (args) => (
    <div role="radiogroup" aria-label="Rule to keep" className="w-80 space-y-2">
      {[
        { id: 'a', name: 'Engineering - US', checked: true },
        { id: 'b', name: 'Engineering - EU', checked: false },
      ].map((rule) => (
        <div
          key={rule.id}
          className={`relative flex items-center justify-between rounded-md border px-3 py-2 ${
            rule.checked ? 'border-primary bg-primary-light' : 'border-neutral-200 bg-white'
          }`}
        >
          <StretchedButton
            {...args}
            label={`Keep ${rule.name}`}
            checked={rule.checked}
            describedBy={`choice-${rule.id}`}
          />
          <span id={`choice-${rule.id}`} className="text-sm text-neutral-900">
            {rule.name}
          </span>
          <div className="relative z-10">
            <IconButton label={`View ${rule.name}`} variant="ghost" size="sm">
              <Icon type="chevron-right" size="sm" />
            </IconButton>
          </div>
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    // A name per choice, not one shared label: a description is not a name.
    const first = canvas.getByRole('radio', { name: 'Keep Engineering - US' });
    const second = canvas.getByRole('radio', { name: 'Keep Engineering - EU' });
    await expect(first).toBeChecked();
    await expect(second).not.toBeChecked();
    await userEvent.click(second);
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

/**
 * Reading intent: a pointer resting on the card — or focus landing on it — calls
 * `onIntent` once after a short dwell, so what the click opens can already be
 * loading. A pointer that only passes over the card asks for nothing.
 */
export const ReadingIntent: Story = {
  ...Default,
  args: { onIntent: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const card = canvas.getByRole('button', { name: 'View group details' });

    // Passing over: in and straight out again, inside the dwell.
    await userEvent.hover(card);
    await userEvent.unhover(card);
    await expect(args.onIntent).not.toHaveBeenCalled();

    // Resting: the dwell elapses and intent is read, once.
    await userEvent.hover(card);
    await waitFor(() => expect(args.onIntent).toHaveBeenCalledTimes(1));
  },
};
