import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PinRail from './PinRail';
import type { WorkingSetRef } from '../../../../shared/storage/workingSetStore';

const pin = (kind: WorkingSetRef['kind'], id: string, name: string): WorkingSetRef => ({
  kind,
  id,
  name,
  lastSeenAt: 1,
});
const ENGINEERING = pin('group', '00gFAKE0000000000001', 'Engineering');
const JOE = pin('user', '00uFAKE0000000000001', 'Joe Park');
const SALESFORCE = pin('app', '0oaFAKE0000000000001', 'Salesforce');

const meta = {
  title: 'Home/Pinned/PinRail',
  component: PinRail,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The pins as a row of toggles: one is selected and described below. A kind filter ' +
          'sits above once the pins span more than one kind.',
      },
    },
  },
  args: {
    kinds: ['group', 'user', 'app'],
    filter: 'all',
    onFilter: fn(),
    pins: [ENGINEERING, JOE, SALESFORCE],
    selected: ENGINEERING,
    onSelect: fn(),
  },
} satisfies Meta<typeof PinRail>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three kinds: a filter, and the selected pin pressed. */
export const MixedKinds: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Engineering' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Joe Park' }));
    await expect(args.onSelect).toHaveBeenCalledWith(JOE);
    await userEvent.click(
      within(canvas.getByRole('group', { name: 'Show pins' })).getByRole('button', {
        name: 'Users',
      }),
    );
    await expect(args.onFilter).toHaveBeenCalledWith('user');
  },
};

/** One kind: nothing to filter, so no filter. */
export const OneKind: Story = {
  args: { kinds: ['group'], pins: [ENGINEERING] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByRole('group', { name: 'Show pins' }),
    ).not.toBeInTheDocument();
  },
};
