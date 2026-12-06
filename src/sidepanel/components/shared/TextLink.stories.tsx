import type { Meta, StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import TextLink from './TextLink';

/** The chromeless inline text control — a phrase in a line of text that acts. */
const meta = {
  title: 'Components/Design system/TextLink',
  component: TextLink,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A real `<button>` that reads as a phrase: no box, no padding, no minimum height, so ' +
          'it fits inside a 20px line without moving it.\n\n' +
          'Four tones (`neutral` for a path segment, `muted` for metadata that acts, `primary` ' +
          'for an offer, `danger` for the one fix to a fault), three sizes (`sm` 12px, `md` 14px, ' +
          '`lg` 16px) and three weights. Reach for `Button variant="link"` instead when the ' +
          'control sits in a row of buttons and must match their height.',
      },
    },
  },
  argTypes: {
    children: { description: 'Visible content; its text is the accessible name.' },
    onClick: { description: 'Activation handler.' },
    tone: { description: 'Ink. Defaults to `primary`.' },
    size: { description: 'Type size. Defaults to `md`.' },
    weight: { description: 'Font weight. Defaults to `medium`.' },
    title: { description: 'Native tooltip.' },
    ariaLabel: {
      description: 'Overrides the accessible name; must contain the visible text.',
    },
    expanded: { description: 'Reflected as `aria-expanded` on a link that opens a popover.' },
    hasPopup: { description: 'Reflected as `aria-haspopup`: `menu`, `dialog` or `listbox`.' },
    controls: { description: 'Id of the region the link opens, as `aria-controls`.' },
    buttonRef: { description: 'Ref to the underlying button.' },
    className: { description: 'Layout classes only (gap, height, padding, truncation).' },
  },
  args: { children: 'Groups', onClick: fn() },
} satisfies Meta<typeof TextLink>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A link and the popover it opens, so the story can watch `aria-expanded` follow. */
const PopoverHarness: React.FC<React.ComponentProps<typeof TextLink>> = (args) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col items-start gap-2">
      <TextLink
        {...args}
        size="sm"
        expanded={open}
        hasPopup="dialog"
        controls="add-popover"
        onClick={() => setOpen((was) => !was)}
      />
      {open && (
        <div id="add-popover" role="dialog" aria-label="Add a condition" className="text-sm">
          Pick a condition.
        </div>
      )}
    </div>
  );
};

/** The default `primary` tone. */
export const Default: Story = {};

/** Every tone, side by side. */
export const Tones: Story = {
  render: (args) => (
    <div className="flex items-center gap-4">
      <TextLink {...args} tone="neutral" weight="regular">
        Groups
      </TextLink>
      <TextLink {...args} tone="muted">
        00gFAKEeng00001
      </TextLink>
      <TextLink {...args} tone="primary">
        Show here
      </TextLink>
      <TextLink {...args} tone="danger" size="sm" weight="semibold">
        Sign in
      </TextLink>
    </div>
  ),
};

/** A link that opens a popover reports it: `aria-haspopup`, `aria-controls`, and `aria-expanded` that follows the state. */
export const OpensPopover: Story = {
  args: { children: '+ Add condition' },
  render: (args) => <PopoverHarness {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('button', { name: '+ Add condition' });
    expect(link).toHaveAttribute('aria-haspopup', 'dialog');
    expect(link).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(link);
    expect(link).toHaveAttribute('aria-expanded', 'true');
    expect(canvas.getByRole('dialog', { name: 'Add a condition' })).toBeInTheDocument();
  },
};
