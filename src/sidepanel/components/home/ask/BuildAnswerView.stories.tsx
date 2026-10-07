import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import BuildAnswerView from './BuildAnswerView';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import type { BuildAnswer } from '../../../ask/answers';

const handlers = { rule: fn(), ruleDraft: fn(), group: fn(), user: fn() };

const engineering = { kind: 'group' as const, id: '00gFAKE0000000000001', name: 'Engineering' };
const predicate = { attr: 'department', op: 'eq' as const, value: 'Engineering' };

const preview: BuildAnswer = {
  verb: 'build',
  predicate,
  group: engineering,
  completeness: 'complete',
  outcome: {
    kind: 'preview',
    expression: 'user.department=="Engineering"',
    matchCount: 412,
    joinCount: 38,
    overlaps: [{ id: '0prFAKE0000000000001', name: 'Engineering — all' }],
  },
  established: [engineering],
};

const meta = {
  title: 'Home/Ask/BuildAnswerView',
  component: BuildAnswerView,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <NavigationProvider handlers={handlers}>
        <Story />
      </NavigationProvider>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'A settled Build: who a rule would match and who would join, the expression it would ' +
          'carry, and any rule already feeding the group on exactly that condition. Nothing is ' +
          'written here: the hand-off drafts the rule in the rule builder.',
      },
    },
  },
  args: { answer: preview },
} satisfies Meta<typeof BuildAnswerView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A preview, an exact overlap, and the hand-off carrying the expression. */
export const Preview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.textContent).toContain('38 users would join Engineering');
    await expect(canvas.getByText('user.department=="Engineering"')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: /Draft the rule for Engineering/ }));
    await expect(handlers.ruleDraft).toHaveBeenCalledWith({
      groupId: engineering.id,
      expression: 'user.department=="Engineering"',
    });
  },
};

/** A value it cannot quote provably: no expression, no hand-off. */
export const Unquotable: Story = {
  args: {
    answer: {
      verb: 'build',
      predicate: { ...predicate, value: `O'Brien "core"` },
      group: engineering,
      completeness: 'complete',
      outcome: { kind: 'withheld', reason: 'undraftable-value' },
      established: [engineering],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toContain('Not drafted');
    await expect(within(canvasElement).queryByRole('button')).not.toBeInTheDocument();
  },
};

/** The roster did not finish: no numbers. */
export const RosterUnread: Story = {
  args: {
    answer: {
      verb: 'build',
      predicate,
      group: engineering,
      completeness: { partial: 'walk-failed' },
      outcome: { kind: 'withheld', reason: 'roster-incomplete' },
      established: [engineering],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toContain('who would join isn’t known');
  },
};
