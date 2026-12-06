import type { Meta, StoryObj } from '@storybook/react-vite';
import MemberTable, { ParamTable } from './MemberTable';
import { classEntryFixture, moduleFixture } from './internalsFixture';
import type { ParamRow } from './types';

const interfaceMembers =
  moduleFixture.entries?.find((e) => e.name === 'UsePoliciesDataOptions')?.members ?? [];
const params = moduleFixture.entries?.find((e) => e.name === 'fetchPolicyList')?.params ?? [];

/** The property and method table of an interface or class entry. */
const meta = {
  title: 'Components/Docs site/Internals/MemberTable',
  component: MemberTable,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Members carry their flags and, when not exported, a visibility mark. Hidden members are left out unless `showInternal` is on or a link landed on one; a table with nothing to show renders nothing. `ParamTable` is the parameters variant and adds a Default column only when a row has one.',
      },
    },
  },
  args: { rows: interfaceMembers, showInternal: false },
  argTypes: {
    rows: { description: 'The members of the entry.' },
    showInternal: { description: 'Show private, protected and internal members.' },
    revealed: { description: 'A member a link landed on, shown even when its visibility is off.' },
  },
} satisfies Meta<typeof MemberTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Members: Story = {};

export const PrivateHidden: Story = {
  args: { rows: classEntryFixture.members ?? [], showInternal: false },
};

export const PrivateShown: Story = {
  args: { rows: classEntryFixture.members ?? [], showInternal: true },
};

export const Parameters: Story = {
  render: () => <ParamTable rows={params} />,
};

const withDefaults: ParamRow[] = [
  ...params.slice(0, 1),
  { name: 'force', optional: true, defaultValue: 'false', doc: 'Bypass the cache.' },
];

export const ParametersWithDefaults: Story = {
  render: () => <ParamTable rows={withDefaults} />,
};
