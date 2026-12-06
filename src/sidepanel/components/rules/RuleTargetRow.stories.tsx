import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RuleTargetRow from './RuleTargetRow';

const CON = '00gFAKE00000000CON01';

/** One target group in the rule card's edit mode. */
const meta = {
  title: 'Components/App screens/Rules/RuleTargetRow',
  component: RuleTargetRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'A target group in edit mode, on `ListRow`. A kept row offers ✕ (and, once the move ' +
          'flow is wired, a move). A staged addition is `added`-toned with an **Added** badge and ' +
          'what it does to people; ✕ unstages it. A staged removal is `removed`-toned, its name ' +
          'struck through, with a **Removed** badge, its consequence, and **Undo**. An unnamed ' +
          'group says so and shows its id; it is never named by its id.',
      },
    },
  },
  decorators: [
    (Story) => (
      <ul className="space-y-(--sp-inline)">
        <Story />
      </ul>
    ),
  ],
  args: {
    group: { id: CON, name: 'Contractors' },
    change: 'kept',
    onRemove: fn(),
    onRestore: fn(),
  },
  argTypes: {
    group: { description: 'The group this row shows.' },
    change: {
      description: 'Where it stands in the draft.',
      control: 'inline-radio',
      options: ['kept', 'added', 'removed'],
    },
    onRemove: { description: 'Stage a removal, or unstage an addition.' },
    onRestore: { description: 'Put a staged removal back.' },
    onMove: { description: 'Move the group to another rule. Omitted, the control is absent.' },
  },
} satisfies Meta<typeof RuleTargetRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A group the rule keeps. */
export const Kept: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Remove Contractors from this rule' }),
    );
    await expect(args.onRemove).toHaveBeenCalledWith(CON);
  },
};

/** A staged addition, with what it does to people. */
export const Added: Story = {
  args: { change: 'added', group: { id: CON, name: 'Engineering Managers' } },
};

/** A staged removal: struck through, still legible, and undoable. */
export const Removed: Story = {
  args: { change: 'removed' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Undo removing Contractors' }));
    await expect(args.onRestore).toHaveBeenCalledWith(CON);
  },
};

/** No name was loaded: the row says so and shows the id, rather than naming it by its id. */
export const Unnamed: Story = {
  args: { group: { id: CON } },
};

/** A target that no longer exists in Okta. */
export const NoLongerExists: Story = {
  args: { group: { id: CON, missing: true } },
};

/** With a move handler, a kept row also offers the move. */
export const WithMove: Story = {
  args: { onMove: fn() },
};
