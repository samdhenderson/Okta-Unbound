import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import AccessAnswerView from './AccessAnswerView';
import type { AccessAnswer } from '../../../ask/answers';

const jon = { kind: 'user' as const, id: '00uFAKE0000000000002', name: 'Jon Ruiz' };
const salesforce = { kind: 'app' as const, id: '0oaFAKE0000000000001', name: 'Salesforce' };
const salesNa = { kind: 'group' as const, id: '00gFAKE0000000000002', name: 'Sales NA' };
const adSales = { kind: 'group' as const, id: '00gFAKE0000000000009', name: 'AD Sales' };

const no: AccessAnswer = {
  verb: 'access',
  user: jon,
  app: salesforce,
  completeness: 'complete',
  outcome: {
    kind: 'no',
    rulesChecked: 2,
    paths: [
      {
        group: salesNa,
        feed: 'rules',
        rules: [
          {
            rule: { id: '0prFAKE0000000000001', name: 'Sales NA' },
            verdict: { kind: 'fails', clauses: ['user.region == "NA"'] },
          },
          {
            rule: { id: '0prFAKE0000000000002', name: 'Sales contractors' },
            verdict: { kind: 'inactive-would-match' },
          },
        ],
      },
      { group: adSales, feed: 'app-managed' },
    ],
  },
  established: [jon, salesforce, salesNa, adSales],
};

const meta = {
  title: 'Home/Ask/AccessAnswerView',
  component: AccessAnswerView,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A settled Access. “Yes” names the grant as Okta reported it. “No” is stated only after ' +
          'both the user’s app walk and the app’s group walk finished, and lists every way in with ' +
          'what the user fails on each; otherwise the answer is withheld with its reason.',
      },
    },
  },
  args: { answer: no },
} satisfies Meta<typeof AccessAnswerView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No, with the failing clause first and an app-sourced group after. */
export const No: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('user.region == "NA"')).toBeInTheDocument();
    await expect(canvas.getByText(/source app, not from a rule/)).toBeInTheDocument();
  },
};

/** Yes, through a named group. */
export const YesThroughGroup: Story = {
  args: {
    answer: {
      verb: 'access',
      user: jon,
      app: salesforce,
      completeness: 'complete',
      outcome: { kind: 'yes', grant: { scope: 'GROUP', via: salesNa } },
      established: [jon, salesforce, salesNa],
    },
  },
};

/** Yes, with a user-level assignment — never called “direct only”. */
export const YesUserLevel: Story = {
  args: {
    answer: {
      verb: 'access',
      user: jon,
      app: salesforce,
      completeness: 'complete',
      outcome: { kind: 'yes', grant: { scope: 'USER' } },
      established: [jon, salesforce],
    },
  },
};

/** The user's app walk did not finish: no answer, and why. */
export const Withheld: Story = {
  args: {
    answer: {
      verb: 'access',
      user: jon,
      app: salesforce,
      completeness: { partial: 'walk-failed' },
      outcome: { kind: 'withheld', reason: 'user-apps-incomplete' },
      established: [jon, salesforce],
    },
  },
  play: async ({ canvasElement }) => {
    // The headline is painted word by word, so it is matched as the paragraph's text.
    await expect(canvasElement.textContent).toMatch(/Not answered: Jon Ruiz’s app list/);
  },
};
