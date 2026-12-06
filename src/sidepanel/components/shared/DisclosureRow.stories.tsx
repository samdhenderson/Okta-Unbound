import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import DisclosureRow from './DisclosureRow';

/** A chromeless row that shows or hides the region below it. */
const meta = {
  title: 'Components/Design system/DisclosureRow',
  component: DisclosureRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A full-width row button with no border or fill: a chevron, then the caller’s ' +
          'content. It opens and closes the region below it and reports the state through ' +
          '`aria-expanded`. Use it for a node in a tree, where a `CollapsibleSection` per ' +
          'level would nest cards inside cards.\n\n' +
          'The row holds no state. The caller owns `open`, renders the region itself, and ' +
          'passes the region’s `id` as `controls` when it has one. The content is the ' +
          'button’s accessible name, so it must hold text. `align="start"` keeps the ' +
          'chevron on the first line of a label that wraps; `align="center"` suits a ' +
          'one-line label.',
      },
    },
  },
  argTypes: {
    open: { description: 'Whether the region is showing. Sets the chevron and `aria-expanded`.' },
    onToggle: { description: 'Called on every press. The caller flips `open`.' },
    children: { control: false, description: 'The row’s label, and its accessible name.' },
    controls: { description: '`id` of the disclosed region, emitted as `aria-controls`.' },
    size: { description: '`md` is 14px text with a 16px chevron, `sm` is 12px with 12px.' },
    align: {
      description: '`start` pins the chevron to the first line; `center` suits one line.',
    },
    className: { description: 'Layout only (indent, margin). Never colour or type.' },
  },
  args: {
    open: false,
    onToggle: fn(),
    children: <span className="font-mono text-primary-text">saml2:Assertion</span>,
  },
  decorators: [
    (Story) => (
      <div className="w-[320px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DisclosureRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closed: a right chevron, and a press reports to the caller without changing the row. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole('button', { name: 'saml2:Assertion' });
    await expect(row).toHaveAttribute('aria-expanded', 'false');
    await expect(row).not.toHaveAttribute('aria-controls');

    await userEvent.click(row);
    await expect(args.onToggle).toHaveBeenCalledTimes(1);
    await expect(row).toHaveAttribute('aria-expanded', 'false');
  },
};

/** Open: a down chevron. */
export const Open: Story = {
  args: { open: true },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole('button', { name: 'saml2:Assertion' });
    await expect(row).toHaveAttribute('aria-expanded', 'true');
  },
};

/** A label that wraps keeps the chevron on its first line. */
export const WrappingLabel: Story = {
  args: {
    open: true,
    children: (
      <span className="min-w-0 break-all font-mono">
        saml2:AttributeStatement xmlns:xs=&quot;http://www.w3.org/2001/XMLSchema&quot;
        NameFormat=&quot;urn:oasis:names:tc:SAML:2.0:attrname-format:unspecified&quot;
      </span>
    ),
  },
};

/** The small step with a centred chevron, for a dense one-line tree. */
export const SmallCentred: Story = {
  args: {
    size: 'sm',
    align: 'center',
    children: <span className="font-mono">profile: &#123; 4 keys &#125;</span>,
  },
};

const REGION_ID = 'disclosure-row-story-region';

/** Live disclosure: the caller owns the state and the region. */
const AssertionNode = () => {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <DisclosureRow open={open} onToggle={() => setOpen((v) => !v)} controls={REGION_ID}>
        <span className="font-mono text-primary-text">saml2:Subject</span>
      </DisclosureRow>
      {open && (
        <ul id={REGION_ID} className="ml-4 border-l border-neutral-200 pl-2 text-sm">
          <li className="py-0.5 pl-5 font-mono">saml2:NameID: user@example.com</li>
        </ul>
      )}
    </div>
  );
};

/** Press the row and the region it controls appears; press again and it is gone. */
export const DisclosesARegion: Story = {
  render: () => <AssertionNode />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole('button', { name: 'saml2:Subject' });
    await expect(row).toHaveAttribute('aria-expanded', 'false');
    await expect(row).toHaveAttribute('aria-controls', REGION_ID);
    await expect(canvas.queryByText(/user@example\.com/)).not.toBeInTheDocument();

    await userEvent.click(row);
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText(/user@example\.com/)).toBeInTheDocument();

    await userEvent.keyboard('{Enter}');
    await expect(row).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByText(/user@example\.com/)).not.toBeInTheDocument();
  },
};
