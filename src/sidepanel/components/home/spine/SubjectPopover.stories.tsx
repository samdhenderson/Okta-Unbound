import { useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SubjectPopover, { type SubjectPopoverProps } from './SubjectPopover';

const ADA = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Ada Lovelace' };
const ENG = { kind: 'group' as const, id: '00gFAKE0000000000001', name: 'Engineering' };

/** The panel beside a chip in a spine foot, inside a container tall enough to hold it. */
const Framed = (props: Omit<SubjectPopoverProps, 'returnFocusTo'>) => {
  const chip = useRef<HTMLButtonElement>(null);
  return (
    <div className="relative flex h-80 w-[420px] items-end rounded-md border border-neutral-200 bg-white">
      <div className="relative h-14 w-15 bg-neutral-50">
        <button type="button" ref={chip} className="size-full text-xs text-primary-text">
          Okta tab
        </button>
        <SubjectPopover {...props} returnFocusTo={chip} />
      </div>
    </div>
  );
};

/** What the foot chip opens. */
const meta = {
  title: 'Components/App screens/Home/Spine/SubjectPopover',
  component: SubjectPopover,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The panel Spine’s foot chip opens: the Okta tab’s entity and **Use here**; or the ' +
          'subject in use, **Open page** and **Stop using**, and **Use instead** once the Okta ' +
          'tab has moved. A non-modal dialog on the shared overlay hooks: focus moves to its ' +
          'first button, and Escape or a press outside closes it and returns focus to the chip.',
      },
    },
  },
  render: (args) => <Framed {...args} />,
  args: {
    id: 'subject-panel',
    state: { mode: 'offer', entity: ADA, free: true },
    host: 'example.okta.com',
    returnFocusTo: { current: null },
    onClose: fn(),
    onUse: fn(),
    onOpen: fn(),
    onStop: fn(),
  },
} satisfies Meta<typeof SubjectPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The Okta tab is on a user: nothing is read to use them. */
export const OfferUser: Story = {
  play: async ({ args, canvasElement }) => {
    const panel = within(within(canvasElement).getByRole('dialog', { name: 'Okta tab' }));
    await expect(panel.getByText('User · example.okta.com')).toBeInTheDocument();
    await expect(panel.getByText('Rows take the name. Nothing is read.')).toBeInTheDocument();
    await expect(panel.getByRole('button', { name: 'Use here' })).toHaveFocus();
    await userEvent.click(panel.getByRole('button', { name: 'Use here' }));
    await expect(args.onUse).toHaveBeenCalled();
  },
};

/** The Okta tab is on a group: using it reads the member count, and says what that costs. */
export const OfferGroup: Story = {
  args: { state: { mode: 'offer', entity: ENG, free: false } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        'Rows take its name. Using it reads the member count. Takes 1 request.',
      ),
    ).toBeInTheDocument();
  },
};

/** A group in use, its member count read. Escape closes. */
export const InUse: Story = {
  args: {
    state: { mode: 'used', subject: ENG, memberCount: 1284, movedTo: null, movedFree: true },
  },
  play: async ({ args, canvasElement }) => {
    const panel = within(within(canvasElement).getByRole('dialog', { name: 'Home’s subject' }));
    await expect(panel.getByText('Group · 1,284 members · example.okta.com')).toBeInTheDocument();
    await expect(panel.getByRole('button', { name: 'Open page' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(args.onClose).toHaveBeenCalled();
  },
};

/**
 * In use, and the Okta tab moved on to a group: the panel offers it instead, and
 * says what using it reads, as Use here does.
 */
export const Moved: Story = {
  args: {
    state: { mode: 'used', subject: ADA, memberCount: null, movedTo: ENG, movedFree: false },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Okta tab moved to/)).toHaveTextContent(
      'Okta tab moved to Engineering. Rows take its name. Using it reads the member count. Takes 1 request.',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Use instead' }));
    await expect(args.onUse).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Stop using' }));
    await expect(args.onStop).toHaveBeenCalled();
  },
};
