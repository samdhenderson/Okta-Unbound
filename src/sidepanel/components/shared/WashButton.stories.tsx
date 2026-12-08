import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import WashButton from './WashButton';

/** A borderless row cell that acts, marked by a rounded wash on hover and focus. */
const meta = {
  title: 'Components/Design system/WashButton',
  component: WashButton,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'A 36px, borderless row cell for dense lists with no rules between rows. On hover a ' +
          'rounded wash, inset 4px, marks the row; keyboard focus adds a ring on the same ' +
          'rounded inset, so hover and focus share one shape.',
      },
    },
  },
  argTypes: {
    children: { description: 'Visible content, laid out in a row.' },
    onClick: { description: 'Activation handler.' },
    ariaLabel: { description: 'Overrides the accessible name; must contain the visible text.' },
    title: { description: 'Native tooltip: the full text of a label that may be cut short.' },
    className: { description: 'Layout classes only (flex, min width).' },
    buttonRef: { description: 'Ref to the underlying button.' },
  },
  args: { children: 'Users', onClick: fn() },
} satisfies Meta<typeof WashButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One cell; hover or tab to it to see the wash and the ring. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Users' }));
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};

/** A short list with no rules between rows, as the section switcher draws it. */
export const List: Story = {
  render: (args) => (
    <ul className="w-90 rounded-md bg-white py-1 ring-1 ring-neutral-300">
      <li className="flex">
        <WashButton onClick={args.onClick} className="flex-1" ariaLabel="Groups, Engineering">
          <span>Groups</span>
          <span className="truncate text-neutral-600">Engineering</span>
        </WashButton>
      </li>
      <li className="flex">
        <WashButton onClick={args.onClick} className="flex-1" ariaLabel="Apps, Payroll Portal">
          <span>Apps</span>
          <span className="truncate text-neutral-600">Payroll Portal</span>
        </WashButton>
      </li>
    </ul>
  ),
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Apps, Payroll Portal' }),
    );
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};
