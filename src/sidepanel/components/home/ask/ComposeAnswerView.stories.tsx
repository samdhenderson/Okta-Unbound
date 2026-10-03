import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ComposeAnswerView from './ComposeAnswerView';
import type { ComposeAnswer } from '../../../ask/answers';
import { discoverAttributeBreakdowns, rankAttributes } from '../../members/memberAnalytics';
import type { OktaUser } from '../../../../shared/types';

const engineering = { kind: 'group' as const, id: '00gFAKE0000000000001', name: 'Engineering' };

const CITIES = ['Austin', 'Boston', 'Chicago', 'Denver', 'Seattle', 'Toronto', 'Dublin', 'Lisbon'];

/** Forty members: department spelled two ways, eight cities, one cost centre. */
const members = Array.from({ length: 40 }, (_, i) => ({
  id: `00uFAKE00000000000${String(i).padStart(2, '0')}`,
  status: 'ACTIVE',
  profile: {
    login: `member${i}@example.com`,
    email: `member${i}@example.com`,
    firstName: 'Member',
    lastName: String(i),
    department: i % 5 === 0 ? 'engineering' : 'Engineering',
    city: CITIES[i % CITIES.length],
    costCenter: 'CC-100',
  },
})) as unknown as OktaUser[];

/** Ranked exactly as the engine ranks them, with one feeding rule reading `costCenter`. */
const ranked = rankAttributes(discoverAttributeBreakdowns(members), (key) =>
  key === 'costCenter' ? 1 : 0,
);

const answer: ComposeAnswer = {
  verb: 'compose',
  group: engineering,
  completeness: 'complete',
  memberCount: members.length,
  signals: ranked.filter((entry) => entry.flagged),
  quiet: ranked.filter((entry) => !entry.flagged),
  ruleCoupling: 'checked',
  established: [engineering],
};

const meta = {
  title: 'Home/Ask/ComposeAnswerView',
  component: ComposeAnswerView,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A settled Compose: the attributes that stand out across the whole roster, each with ' +
          'the evidence it was flagged on. Nothing is charted until the reader opens one, and a ' +
          'value they tap is what the follow-up questions may carry.',
      },
    },
  },
  args: { answer, tapped: null, onTap: fn() },
} satisfies Meta<typeof ComposeAnswerView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every reason is stated from its evidence; nothing is charted yet. */
export const StandsOut: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // First-seen order: member 0 holds the lower-case spelling.
    await expect(
      canvas.getByText('2 values differ only in case or spacing: engineering, Engineering.'),
    ).toBeInTheDocument();
    await expect(canvas.getByText('A rule feeding this group reads it.')).toBeInTheDocument();
    await expect(canvas.queryByRole('group')).not.toBeInTheDocument();
  },
};

/** Opening an attribute shows its split; tapping a value reports it. */
export const TapAValue: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const [first] = canvas.getAllByRole('button', { name: 'Values' });
    await userEvent.click(first);
    // Opening wraps the header for the body, so the control is a fresh element.
    await expect(canvas.getAllByRole('button', { name: 'Values' })[0]).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const values = canvas.getByRole('group', { name: /Ask about one Department value/ });
    await userEvent.click(within(values).getAllByRole('button')[0]);
    await expect(args.onTap).toHaveBeenCalledWith({
      attr: 'department',
      op: 'eq',
      value: 'Engineering',
    });
  },
};

/** With the rules unread, the answer says the rule signal was not checked. */
export const RulesUnread: Story = {
  args: {
    answer: {
      ...answer,
      ruleCoupling: 'unavailable',
      signals: ranked.filter((entry) => entry.signals.some((s) => s.kind !== 'rule')),
      quiet: ranked.filter((entry) => !entry.signals.some((s) => s.kind !== 'rule')),
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/whether a rule reads an attribute isn’t checked/),
    ).toBeInTheDocument();
  },
};

/** A roster that did not finish: no attribute claims at all. */
export const Withheld: Story = {
  args: {
    answer: {
      verb: 'compose',
      group: engineering,
      completeness: { partial: 'walk-failed' },
      established: [engineering],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toContain('member list didn’t finish loading');
    await expect(within(canvasElement).queryByRole('list')).not.toBeInTheDocument();
  },
};
