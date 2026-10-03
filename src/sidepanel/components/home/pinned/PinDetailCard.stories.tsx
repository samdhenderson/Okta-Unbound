import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PinDetailCard from './PinDetailCard';
import type { EntityFactsRead } from '../../../hooks/useEntityFacts';
import type { EntityLookup } from '../../../entityFacts/entityFacts';
import { prefill } from '../../../ask/then';
import type { WorkingSetRef } from '../../../../shared/storage/workingSetStore';

const GROUP: WorkingSetRef = {
  kind: 'group',
  id: '00gFAKE0000000000001',
  name: 'Engineering',
  lastSeenAt: 1,
};
const USER: WorkingSetRef = {
  kind: 'user',
  id: '00uFAKE0000000000001',
  name: 'Joe Park',
  lastSeenAt: 1,
};
const RULE: WorkingSetRef = {
  kind: 'rule',
  id: '0prFAKE0000000000001',
  name: 'Sales NA',
  lastSeenAt: 1,
};
const groupRef = { kind: 'group' as const, id: GROUP.id, name: GROUP.name };

const detail = (
  lookup: EntityLookup | null,
  extra: Partial<EntityFactsRead> = {},
): EntityFactsRead => ({
  lookup,
  isLoading: false,
  failed: false,
  readAt: lookup ? new Date(2026, 9, 2, 14, 30).getTime() : null,
  refresh: fn(),
  ...extra,
});

const meta = {
  title: 'Home/Pinned/PinDetailCard',
  component: PinDetailCard,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The selected pin: its facts from one read and when that read happened, the ' +
          'questions it can start, and Open / Unpin. A fact the read did not report is left ' +
          'off; a pin Okta reports gone keeps only Unpin.',
      },
    },
  },
  args: {
    pin: GROUP,
    detail: detail({
      kind: 'found',
      facts: {
        kind: 'group',
        name: 'Engineering',
        type: 'OKTA_GROUP',
        memberCount: 1284,
        membershipChanged: null,
      },
    }),
    asks: [prefill('compose', { grp: groupRef }), prefill('build', { grp: groupRef })],
    readable: true,
    onAsk: fn(),
    onOpen: fn(),
    onUnpin: fn(),
  },
} satisfies Meta<typeof PinDetailCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A read group: its count, the read time, its questions, Open and Unpin. */
export const Group: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Engineering' })).toBeInTheDocument();
    await expect(canvas.getByText('1,284')).toBeInTheDocument();
    await expect(canvas.getByRole('status')).toHaveTextContent(/^Read at /);
    await userEvent.click(canvas.getByRole('button', { name: 'What’s inside Engineering?' }));
    await expect(args.onAsk).toHaveBeenCalledWith(args.asks[0]);
    await userEvent.click(canvas.getByRole('button', { name: 'Read this group again' }));
    await expect(args.detail.refresh).toHaveBeenCalled();
  },
};

/** A user who has never signed in, with no department on their profile. */
export const UserNeverSignedIn: Story = {
  args: {
    pin: USER,
    asks: [],
    detail: detail({
      kind: 'found',
      facts: {
        kind: 'user',
        name: 'Joe Park',
        status: 'PROVISIONED',
        department: null,
        lastSignIn: { kind: 'never' },
        textAttributes: {},
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Never signed in')).toBeInTheDocument();
    await expect(canvas.getByText('No department set')).toBeInTheDocument();
  },
};

/** An invalid rule: the status is the badge. No question takes a rule. */
export const InvalidRule: Story = {
  args: {
    pin: RULE,
    asks: [],
    detail: detail({
      kind: 'found',
      facts: { kind: 'rule', name: 'Sales NA', status: 'INVALID', targetGroupCount: 1 },
    }),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('INVALID')).toBeInTheDocument();
  },
};

/** Before the read arrives: the stored name and id, and a line saying it is reading. */
export const Reading: Story = {
  args: { detail: detail(null, { isLoading: true }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent('Reading the group…');
    await expect(canvas.getByRole('button', { name: 'Read this group again' })).toBeDisabled();
  },
};

/** The read failed: said as an alert, with the refresh as the way to try again. */
export const ReadFailed: Story = {
  args: { detail: detail(null, { failed: true }) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      'This group couldn’t be read just now.',
    );
  },
};

/** No Okta tab is connected: nothing can be read, and the card says what would let it. */
export const NoOktaTab: Story = {
  args: { readable: false, detail: detail(null) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(
      'Open an Okta admin tab to read this group.',
    );
  },
};

/** Okta reports the group gone: no question and no Open, only Unpin. */
export const Gone: Story = {
  args: { detail: detail({ kind: 'missing' }) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Okta reports no group with this id.',
    );
    await expect(canvas.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('list')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Unpin' }));
    await expect(args.onUnpin).toHaveBeenCalled();
  },
};
