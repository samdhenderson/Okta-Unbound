import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import AccessGroupRow from './AccessGroupRow';
import { MODEL_WITH_FINDINGS, resolveFixtureGroupName } from './appDetail.fixtures';

const rowFor = (groupId: string) => {
  const row = MODEL_WITH_FINDINGS.groups.find((candidate) => candidate.groupId === groupId);
  if (!row) throw new Error(`fixture group ${groupId} missing`);
  return row;
};

/** One assigned group in the Access tree. */
const meta = {
  title: 'Components/App screens/Apps/Detail/AccessGroupRow',
  component: AccessGroupRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'One group the app is assigned to: its size, its priority (as a rank — 1 wins), and ' +
          'its type. The disclosure says what fills it — the rules, with their conditions; ' +
          'members added directly; a directory; another app — and which app attributes the ' +
          'assignment sets.\n\n' +
          'A member count Okta did not report is not drawn; it is never a zero.',
      },
    },
  },
  args: {
    row: rowFor('00gFAKEsales'),
    appLabel: 'Acme CRM',
    expanded: false,
    onToggle: fn(),
    resolveGroupName: resolveFixtureGroupName,
  },
  decorators: [
    // The row is an `<li>`; the tree is its list.
    (Story) => (
      <ul className="max-w-md space-y-1.5">
        <Story />
      </ul>
    ),
  ],
} satisfies Meta<typeof AccessGroupRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Collapsed: name, size, rank. */
export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show what fills Sales' }));
    await expect(args.onToggle).toHaveBeenCalledWith('00gFAKEsales');
  },
};

/** Open on a rule-fed group: the rule, its status, its condition, and the set attribute. */
export const FilledByRule: Story = {
  args: { expanded: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Sales department')).toBeVisible();
    await expect(canvas.getByText(/a rule does not stop that/)).toBeVisible();
  },
};

/** Open on a group whose only rule is inactive. */
export const InactiveRule: Story = {
  args: { row: rowFor('00gFAKEleads'), expanded: true },
};

/** Open on a group mastered by Active Directory. */
export const Directory: Story = {
  args: { row: rowFor('00gFAKEeng'), expanded: true },
};

/** Open on a group another app fills. */
export const FilledByApp: Story = {
  args: { row: rowFor('00gFAKEhrfeed'), expanded: true },
};

/** No member count and no priority reported: neither is drawn as a number. */
export const NothingReported: Story = {
  args: { row: rowFor('00gFAKEpilot'), expanded: true },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/0 members/)).toBeNull();
    await expect(canvas.getByText(/No priority reported/)).toBeVisible();
  },
};
