import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupExportModal from './GroupExportModal';
import type { GroupSummary } from '../../../shared/types';
import { mockUsers } from '../../../test/mocks/fixtures';

const sampleGroups: GroupSummary[] = [
  {
    id: '00g1',
    name: 'Engineering',
    description: 'All engineering staff',
    type: 'OKTA_GROUP',
    memberCount: 128,
    hasRules: true,
    ruleCount: 2,
    created: new Date('2023-01-15'),
    lastUpdated: new Date('2026-06-01'),
  },
  {
    id: '00g2',
    name: 'Salesforce Users',
    description: 'Mastered by the Salesforce app',
    type: 'APP_GROUP',
    memberCount: 42,
    hasRules: false,
    ruleCount: 0,
    sourceAppId: 'app1',
    sourceAppName: 'Salesforce',
    created: new Date('2022-11-03'),
    lastUpdated: new Date('2026-05-20'),
  },
  {
    id: '00g3',
    name: 'Everyone',
    type: 'BUILT_IN',
    memberCount: 1450,
    hasRules: false,
    ruleCount: 0,
    created: new Date('2020-01-01'),
  },
];

const manyGroups: GroupSummary[] = Array.from({ length: 25 }, (_, i) => ({
  id: `00g${i + 1}`,
  name: `Group ${i + 1}`,
  type: 'OKTA_GROUP',
  memberCount: (i + 1) * 10,
  hasRules: i % 3 === 0,
  ruleCount: i % 3 === 0 ? 1 : 0,
}));

/** Modal for exporting a set of groups (and optionally their members) to CSV. */
const meta = {
  title: 'Groups/GroupExportModal',
  component: GroupExportModal,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Modal for exporting a set of groups (and optionally their members) to CSV, from either an ad-hoc selection or a saved collection — the latter names the title and filename.\n\n' +
          'Export is blocked when no Okta tab is connected (`targetTabId` null), and the modal renders nothing when closed.',
      },
    },
  },
  argTypes: {
    isOpen: { description: 'Whether the modal is visible.' },
    onClose: { description: 'Closes the modal.' },
    groups: { description: 'Groups included in the export.' },
    targetTabId: { description: 'Connected Okta tab id; export is blocked when null.' },
    exportType: {
      description:
        'Whether the source is an ad-hoc selection or a saved collection (affects filename).',
    },
    collectionName: {
      description:
        'Collection name, used for the title/filename when `exportType` is `collection`.',
    },
    onFetchMembers: { description: "Fetches a group's members for the optional member-list CSV." },
  },
  args: {
    isOpen: true,
    onClose: fn(),
    groups: sampleGroups,
    targetTabId: 1,
    exportType: 'selection',
    onFetchMembers: fn(async () => mockUsers.slice(0, 5)),
  },
} satisfies Meta<typeof GroupExportModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Default export of an ad-hoc group selection. */
export const Default: Story = {};

/** Exporting a saved collection uses the collection name for the title/filename. */
export const Collection: Story = {
  args: {
    exportType: 'collection',
    collectionName: 'Q3 Access Review',
  },
};

/** No Okta tab connected — attempting an export surfaces the inline error notice. */
export const Disabled: Story = {
  args: { targetTabId: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /Export \(3\)/ }));
    await canvas.findByText('No Okta tab connected');
  },
};

/** Enabling "Include member list" past 20 groups raises the "may take a while" warning. */
export const LargeExport: Story = {
  args: { groups: manyGroups },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(/may take a while/)).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole('checkbox', { name: /Include member list/ }));
    await expect(await canvas.findByText(/Exporting members for 25 groups/)).toBeInTheDocument();
  },
};

/** Closed state — renders nothing. */
export const Closed: Story = {
  args: { isOpen: false },
};
