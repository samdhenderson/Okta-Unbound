import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import CompareAnswerView from './CompareAnswerView';
import type { CompareAnswer } from '../../../ask/answers';

const joe = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };
const jon = { kind: 'user' as const, id: '00uFAKE0000000000002', name: 'Jon Ruiz' };
const salesNa = { kind: 'group' as const, id: '00gFAKE0000000000002', name: 'Sales NA' };
const salesforce = { kind: 'app' as const, id: '0oaFAKE0000000000001', name: 'Salesforce' };

const complete: CompareAnswer = {
  verb: 'compare',
  a: joe,
  b: jon,
  groups: { onlyA: [salesNa], onlyB: [], shared: 3 },
  completeness: 'complete',
  apps: { onlyA: [salesforce], onlyB: [], shared: 2 },
  focus: {
    app: salesforce,
    a: { reaches: true, grant: { scope: 'GROUP', via: salesNa } },
    b: { reaches: false },
  },
  established: [joe, jon, salesNa, salesforce],
};

const meta = {
  title: 'Home/Ask/CompareAnswerView',
  component: CompareAnswerView,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A settled Compare. The group difference is always stated; the app difference only when ' +
          'both app walks finished — a short list would invent differences, so the incomplete ' +
          'answer carries no app claim at all and says why.',
      },
    },
  },
  args: { answer: complete },
} satisfies Meta<typeof CompareAnswerView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Both walks finished, narrowed to one app. */
export const Complete: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Joe Park reaches Salesforce through Sales NA.'),
    ).toBeInTheDocument();
    await expect(canvas.getByText('Jon Ruiz isn’t assigned Salesforce.')).toBeInTheDocument();
  },
};

/** An app walk did not finish: the groups are stated, the apps withheld. */
export const AppsWithheld: Story = {
  args: {
    answer: {
      verb: 'compare',
      a: joe,
      b: jon,
      groups: { onlyA: [salesNa], onlyB: [], shared: 3 },
      completeness: { partial: 'walk-failed' },
      established: [joe, jon, salesNa],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Apps aren’t compared/)).toBeInTheDocument();
    await expect(canvas.queryByText(/Apps only/)).not.toBeInTheDocument();
  },
};

/** No differences at all. */
export const Identical: Story = {
  args: {
    answer: {
      ...complete,
      groups: { onlyA: [], onlyB: [], shared: 4 },
      apps: { onlyA: [], onlyB: [], shared: 2 },
      focus: null,
    },
  },
};
