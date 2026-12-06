import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import BulkTargetList from './BulkTargetList';
import type { BulkTargetList as State } from '../../hooks/useBulkTargetList';
import type { TargetEntry } from '../../hooks/bulkTargets';
import type { OktaUser } from '../../../shared/types';

/** Placeholder people — never a real org's. */
const person = (id: string, first: string, last: string): OktaUser => ({
  id,
  status: 'ACTIVE',
  profile: {
    firstName: first,
    lastName: last,
    email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`,
    login: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`,
  },
});
const KWAME = person('00uFAKEKWAME000001', 'Kwame', 'Mensah');
const SOFIA = person('00uFAKESOFIA000001', 'Sofia', 'Rossi');
const HANA = person('00uFAKEHANA0000001', 'Hana', 'Kim');
const AMARA = person('00uFAKEAMARA000001', 'Amara', 'Okonkwo');

const base: State = {
  phase: 'edit',
  text: '',
  setText: fn(),
  distinct: 0,
  repeated: 0,
  unsendable: 0,
  loginCost: 0,
  overCap: false,
  entries: [],
  emailCost: 0,
  running: null,
  users: [],
  lookUp: fn(async () => undefined),
  searchEmails: fn(async () => undefined),
  remove: fn(),
  edit: fn(),
  reset: fn(),
};

const resolvedEntries: TargetEntry[] = [
  { text: 'amara.okonkwo@example.com', outcome: { kind: 'member', user: AMARA, via: 'login' } },
  { text: 'kwame.mensah@example.com', outcome: { kind: 'resolved', user: KWAME, via: 'login' } },
  { text: 'sofia.rossi@example.com', outcome: { kind: 'resolved', user: SOFIA, via: 'login' } },
  { text: 'j.doe@example.com', outcome: { kind: 'not-found', emailTried: false } },
  { text: 'hana.kim@example.com', outcome: { kind: 'resolved', user: HANA, via: 'login' } },
];

/**
 * A pasted list of people: the field and its exact cost, then chips for who
 * resolved, who is already there, and every entry that did not — flagged with
 * why, never dropped.
 */
const meta = {
  title: 'Components/Design system/BulkTargetList',
  component: BulkTargetList,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Paste logins or emails, one per line. Before anything is sent the list states how ' +
          'many distinct entries it holds, how many repeats were counted once, and exactly what ' +
          'looking them up by login costs — one request each. Misses shaped like an email are ' +
          'offered a separate search by email with its own count. An email two people share is ' +
          'flagged and never picked; every unresolved entry stays on screen with its reason.',
      },
    },
  },
  args: { list: base },
} satisfies Meta<typeof BulkTargetList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Empty: nothing to look up yet. */
export const Empty: Story = {};

/** A pasted list, quoted exactly: distinct entries, a repeat counted once, the request count. */
export const Quoted: Story = {
  args: {
    list: {
      ...base,
      text: 'amara.okonkwo@example.com\nkwame.mensah@example.com\nsofia.rossi@example.com\nkwame.mensah@example.com\nj.doe@example.com\nhana.kim@example.com',
      distinct: 5,
      repeated: 1,
      loginCost: 5,
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/Looking them up by login takes 5 requests\./),
    ).toBeInTheDocument();
  },
};

/** Over the cap: refused whole, before a single request. */
export const OverTheCap: Story = {
  args: { list: { ...base, text: '…', distinct: 240, loginCost: 240, overCap: true } },
};

/** Resolved: chips to add, one already a member, and a miss with the priced email offer. */
export const Resolved: Story = {
  args: {
    list: {
      ...base,
      phase: 'resolved',
      entries: resolvedEntries,
      emailCost: 1,
      users: [KWAME, SOFIA, HANA],
    },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('To add · 3')).toBeInTheDocument();
    await expect(canvas.getByText('Already in the group · 1')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Search 1 email' }));
    await expect(args.list.searchEmails).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Kwame Mensah' }));
    await expect(args.list.remove).toHaveBeenCalledWith(1);
  },
};

/** After the email pass: an email two people share stays flagged, never picked. */
export const AmbiguousEmail: Story = {
  args: {
    list: {
      ...base,
      phase: 'resolved',
      entries: [
        ...resolvedEntries.slice(0, 3),
        { text: 'j.doe@example.com', outcome: { kind: 'ambiguous' } },
        { text: 'old.account@example.com', outcome: { kind: 'not-found', emailTried: true } },
        { text: 'has space', outcome: { kind: 'unsendable' } },
        { text: 'ops@example.com', outcome: { kind: 'failed' } },
      ],
      users: [KWAME, SOFIA],
    },
  },
};

/** Looking up: the spinner names what it is spending. */
export const LookingUp: Story = {
  args: { list: { ...base, phase: 'looking-up', running: 'login', loginCost: 5 } },
};

/** 360px: chips wrap, long names truncate inside their chip. */
export const At360: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: Resolved.args,
};
