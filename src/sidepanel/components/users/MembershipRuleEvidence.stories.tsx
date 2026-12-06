import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import MembershipRuleEvidence from './MembershipRuleEvidence';
import { NavigationProvider } from '../../contexts/NavigationContext';
import type { MembershipRule, OktaUser } from '../../../shared/types';

const handlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

/** An obviously fake user. Note what is *not* on the profile: `costCenter`. */
const user: OktaUser = {
  id: '00uFAKE00000000000001',
  status: 'ACTIVE',
  profile: {
    login: 'user@example.com',
    email: 'user@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    department: 'Engineering',
    title: 'Intern',
    countryCode: 'GB',
  },
};

const rule = (id: string, name: string, conditionExpression: string): MembershipRule => ({
  id,
  name,
  status: 'ACTIVE',
  conditionExpression,
});

/** One attribute, one comparison — the shape most rules actually take. */
const singleClause = rule(
  '0prFAKErule00001',
  'Auto-add Engineers',
  'user.department == "Engineering"',
);

/** Three clauses over three attributes, so the ledger has something to check. */
const multiClause = rule(
  '0prFAKErule00002',
  'EMEA engineering interns',
  'user.department == "Engineering" && user.countryCode == "GB" && user.title == "Intern"',
);

/** Reads an attribute this user simply does not have — a `Fail`, not a "we could not tell". */
const missingAttribute = rule('0prFAKErule00003', 'Cost-centre 4100', 'user.costCenter == "4100"');

/** A clause the evaluator cannot resolve at all: neutral, never `danger`. */
const unevaluable = rule(
  '0prFAKErule00004',
  'Contractor VPN',
  'isMemberOfGroup("00gFAKE00000000000009")',
);

/** One attributed rule inside a Groups-pane row's disclosure. */
const meta = {
  title: 'Components/App screens/Users/MembershipRuleEvidence',
  component: MembershipRuleEvidence,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          "The evidence card behind one membership: a link to the rule and the condition itself. Without a user, `Reads` chips name the profile attributes it reads (from walking the parsed AST, so an unparseable condition yields no chips rather than an empty row); with one, the ledger's evidence lines state that instead.\n\n" +
          'With a `user`, the condition is rendered by `ClauseLedger` — the tree the tenant wrote, with the profile value that drove each clause. Without one there is nothing to evaluate against, so the raw condition is shown instead.',
      },
    },
  },
  // The card lives inside a row's disclosure, on the canvas surface. The
  // `NavigationProvider` is what makes the rule name a real link rather than its
  // plain-text fallback.
  decorators: [
    (Story: () => React.ReactElement) => (
      <NavigationProvider handlers={handlers}>
        <div className="bg-white p-4">
          <Story />
        </div>
      </NavigationProvider>
    ),
  ],
  args: {
    rule: singleClause,
    user,
  },
  argTypes: {
    rule: { description: 'One rule this membership is attributed to.' },
    user: {
      description:
        'The user to explain the condition against. Omitted, the raw condition is shown — an explanation would have nothing to evaluate.',
    },
  },
} satisfies Meta<typeof MembershipRuleEvidence>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A user is supplied, so the condition is explained clause by clause against them. */
export const Default: Story = {};

/** The same rule with the clause ledger resolving to `Pass`. */
export const EvaluatedAgainstUser: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The attribute is named in the clause phrase, and its evidence line carries the
    // full path and value — the ledger is the one statement of what the rule reads.
    await expect(canvas.getAllByText('department')).toHaveLength(1);
    await expect(canvas.getByText('user.department')).toBeInTheDocument();
    await expect(canvas.queryByText('Reads')).toBeNull();
    // …and the checklist states the outcome in words, never in colour alone.
    await expect(canvas.getByText('Pass')).toBeInTheDocument();
  },
};

/**
 * No user, so the card falls back to the raw condition text: the absence of an
 * explanation, not a degraded one.
 */
export const WithoutUser: Story = {
  args: { user: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('user.department == "Engineering"')).toBeInTheDocument();
    await expect(canvas.queryByText('Pass')).toBeNull();
    // No ledger, so the "Reads" strip is the only statement of what the rule reads.
    await expect(canvas.getByText('Reads')).toBeInTheDocument();
    await expect(canvas.getByText('department')).toBeInTheDocument();
  },
};

/**
 * Three clauses over three attributes. Each gets its own row with the value that
 * drove it, which is the whole reason this replaced a flat `<code>` dump.
 */
export const MultiClauseCondition: Story = {
  args: { rule: multiClause },
};

/** The same multi-clause rule with no user: one block of text, and no verdicts. */
export const MultiClauseWithoutUser: Story = {
  args: { rule: multiClause, user: undefined },
};

/**
 * The condition reads `costCenter`, which this user does not have. The chip still
 * names the attribute — the rule genuinely reads it — and the clause resolves to
 * a stated `Fail` rather than to a blank row.
 */
export const AttributeTheUserLacks: Story = {
  args: { rule: missingAttribute },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The ledger names it in the clause phrase and on its evidence line, so the rule
    // reading it survives the attribute being absent from the user.
    await expect(canvas.getByText('costCenter')).toBeInTheDocument();
    await expect(canvas.getByText('user.costCenter')).toBeInTheDocument();
  },
};

/**
 * A clause the evaluator cannot resolve renders neutrally: "we could not check this"
 * never borrows the treatment reserved for "this person does not qualify".
 */
export const UnevaluableClause: Story = {
  args: { rule: unevaluable },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Not evaluated')).toBeInTheDocument();
  },
};

/** The 360px floor: a long condition wraps inside the card rather than clipping. */
export const Compact: Story = {
  args: { rule: multiClause },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
