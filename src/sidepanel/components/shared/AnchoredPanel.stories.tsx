import type { Meta, StoryObj } from '@storybook/react-vite';
import React, { useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import AnchoredPanel from './AnchoredPanel';
import Button from './Button';
import TextLink from './TextLink';

/** A chip and the panel it opens, so the stories can watch focus leave and come back. */
const Harness: React.FC<{ startOpen?: boolean }> = ({ startOpen = false }) => {
  const [open, setOpen] = useState(startOpen);
  const chipRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="relative inline-block">
      <TextLink
        buttonRef={chipRef}
        size="sm"
        expanded={open}
        hasPopup="dialog"
        controls="subject-panel"
        onClick={() => setOpen((was) => !was)}
      >
        Engineering
      </TextLink>
      {open && (
        <AnchoredPanel
          id="subject-panel"
          ariaLabel="Group in use"
          returnFocusTo={chipRef}
          onClose={() => setOpen(false)}
          className="absolute top-full left-0 z-30 mt-2 w-64"
        >
          <p className="text-sm font-semibold text-neutral-900">Engineering</p>
          <p className="text-xs text-neutral-600">Okta group, 42 members</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={() => setOpen(false)}>
              Open page
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
              Stop using
            </Button>
          </div>
        </AnchoredPanel>
      )}
    </div>
  );
};

const meta = {
  title: 'Components/Design system/AnchoredPanel',
  component: AnchoredPanel,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A small non-modal dialog that floats beside the control that opened it. Focus moves ' +
          'to its first button on open. Escape, a press outside or tabbing out closes it, and ' +
          'focus goes back to the opener.\n\n' +
          'The caller positions it with `className` inside a positioned ancestor. For a list of ' +
          'choices use `Popover` or `Menu`, which open in flow.',
      },
    },
  },
  argTypes: {
    id: { description: 'DOM id, named by the opener’s `aria-controls`.' },
    ariaLabel: { description: 'Accessible name of the dialog.' },
    returnFocusTo: { description: 'Ref to the opener: focus returns there.' },
    onClose: { description: 'Called on Escape, an outside press, or tabbing out.' },
    className: { description: 'Position and width classes only.' },
  },
  render: () => <Harness startOpen />,
  args: {
    id: 'subject-panel',
    ariaLabel: 'Group in use',
    returnFocusTo: { current: null },
    onClose: () => {},
    children: null,
  },
} satisfies Meta<typeof AnchoredPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Open: a named dialog holding two buttons, with focus on the first. */
export const Open: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const panel = canvas.getByRole('dialog', { name: 'Group in use' });
    expect(panel).not.toHaveAttribute('aria-modal');
    await waitFor(() =>
      expect(within(panel).getByRole('button', { name: 'Open page' })).toHaveFocus(),
    );
  },
};

/** Escape closes the panel and hands focus back to the control that opened it. */
export const EscapeReturnsFocus: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = canvas.getByRole('button', { name: 'Engineering' });
    await userEvent.click(chip);
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Open page' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).not.toBeInTheDocument());
    expect(chip).toHaveFocus();
  },
};

/** A press outside the panel closes it. */
export const OutsidePressCloses: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-24">
      <Harness startOpen />
      <Button size="sm" variant="ghost" onClick={() => {}}>
        Elsewhere
      </Button>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole('dialog')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Elsewhere' }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).not.toBeInTheDocument());
  },
};
