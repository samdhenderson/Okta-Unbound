import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import FindAnswerView from './FindAnswerView';
import type { FindAnswer } from '../../../ask/answers';

const predicate = { attr: 'department', op: 'eq' as const, value: 'Engineering' };
const users = Array.from({ length: 30 }, (_, i) => ({
  kind: 'user' as const,
  id: `00uFAKE00000000000${String(i).padStart(2, '0')}`,
  name: `User ${i + 1}`,
}));

const complete: FindAnswer = {
  verb: 'find',
  predicate,
  users,
  completeness: 'complete',
  total: users.length,
  variants: 2,
  established: users,
};

const meta = {
  title: 'Home/Ask/FindAnswerView',
  component: FindAnswerView,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A settled Find: how many users hold the value exactly, the users themselves, and how ' +
          'many hold it in another case or spacing — named, never counted as matches.',
      },
    },
  },
  args: { answer: complete },
} satisfies Meta<typeof FindAnswerView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every page arrived: a total, the variants named apart, the first users listed. */
export const Complete: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(/2 more users hold the value in another case/),
    ).toBeInTheDocument();
    await expect(within(canvas.getByRole('list')).getAllByRole('listitem')).toHaveLength(24);
  },
};

/** Show all lists every match and says it controls the list; Show fewer takes it back. */
export const ShowAll: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: 'Show all 30' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAttribute('aria-controls', canvas.getByRole('list').id);
    await userEvent.click(toggle);
    await expect(within(canvas.getByRole('list')).getAllByRole('listitem')).toHaveLength(30);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveAccessibleName('Show fewer');
  },
};

/** No user holds it. */
export const NoMatch: Story = {
  args: { answer: { ...complete, users: [], total: 0, variants: 0, established: [] } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toContain('No user has department = Engineering.');
  },
};

/** A page failed: the matches read are listed, under a headline with no total. */
export const NotCounted: Story = {
  args: {
    answer: {
      verb: 'find',
      predicate,
      users: users.slice(0, 3),
      completeness: { partial: 'walk-failed' },
      read: 3,
      established: users.slice(0, 3),
    },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toContain('so no total is stated');
  },
};
