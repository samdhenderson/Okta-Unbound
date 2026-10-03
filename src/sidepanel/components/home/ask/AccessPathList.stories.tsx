import type { Meta, StoryObj } from '@storybook/react-vite';
import AccessPathList from './AccessPathList';

const jon = { kind: 'user' as const, id: '00uFAKE0000000000002', name: 'Jon Ruiz' };
const group = (n: number, name: string) => ({
  kind: 'group' as const,
  id: `00gFAKE000000000000${n}`,
  name,
});

const meta = {
  title: 'Home/Ask/AccessPathList',
  component: AccessPathList,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Every way into an app a user does not have: the granting group, how it gets members, ' +
          'and each feeding rule’s verdict. A failed rule is the broken edge, painted danger; a ' +
          'clause the evaluator cannot read is withheld, never rounded to a failure.',
      },
    },
  },
  args: {
    user: jon,
    paths: [
      {
        group: group(1, 'Sales NA'),
        feed: 'rules',
        rules: [
          {
            rule: { id: '0prFAKE0000000000001', name: 'Sales NA' },
            verdict: {
              kind: 'fails',
              clauses: ['user.region == "NA"', 'user.department == "Sales"'],
            },
          },
          {
            rule: { id: '0prFAKE0000000000002', name: 'Region map' },
            verdict: { kind: 'unevaluable' },
          },
          {
            rule: { id: '0prFAKE0000000000003', name: 'Sales leads' },
            verdict: { kind: 'excluded' },
          },
          { rule: { id: '0prFAKE0000000000004', name: 'Sales all' }, verdict: { kind: 'matches' } },
        ],
      },
      { group: group(2, 'Salesforce admins'), feed: 'rules', rules: [] },
      { group: group(3, 'Partners'), feed: 'rules-unavailable' },
    ],
  },
} satisfies Meta<typeof AccessPathList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every verdict and feed a path can carry. */
export const EveryVerdict: Story = {};
