import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import LastLoginFilterPills from './LastLoginFilterPills';

/** The member filter panel's "Last login" section: mode pills over window pills. */
const meta = {
  title: 'Components/App screens/Members/LastLoginFilterPills',
  component: LastLoginFilterPills,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Single-choice last-login filter for the member list. The mode row is Any (no ' +
          'filter), Signed in within, Not signed in within, and Never signed in; the window ' +
          'row picks 1 month to 2 years, counted in calendar months back from now.\n\n' +
          'A mode pill keeps the window already chosen, or starts at 3 months. A window pill ' +
          'keeps the window mode already chosen, or starts at Signed in within. Not signed in ' +
          'within includes members who have never signed in; a member whose last login did ' +
          'not load matches no option.',
      },
    },
  },
  argTypes: {
    value: { description: 'The active last-login filter, or null when none is applied.' },
    onChange: {
      description: 'Apply a filter, replacing the current one, or clear it with null.',
    },
  },
  args: { value: null, onChange: fn() },
} satisfies Meta<typeof LastLoginFilterPills>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No filter: Any is pressed, and a mode pill starts at the 3-month window. */
export const Any: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Any' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Not signed in within' }));
    await expect(args.onChange).toHaveBeenCalledWith({ mode: 'notWithin', window: '3m' });
  },
};

/** Signed in within 3 months: a window pill keeps the mode. */
export const SignedInWithin: Story = {
  args: { value: { mode: 'within', window: '3m' } },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole('button', { name: '3 mo' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(canvas.getByRole('button', { name: '2 yr' }));
    await expect(args.onChange).toHaveBeenCalledWith({ mode: 'within', window: '2y' });
  },
};

/** Never signed in: no window applies, so none is pressed. */
export const Never: Story = {
  args: { value: { mode: 'never' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Never signed in' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    for (const name of ['1 mo', '2 mo', '3 mo', '6 mo', '1 yr', '2 yr']) {
      await expect(canvas.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false');
    }
  },
};
