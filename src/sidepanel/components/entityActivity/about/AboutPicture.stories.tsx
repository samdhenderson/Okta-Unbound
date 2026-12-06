import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import AboutPicture from './AboutPicture';
import { toActivityItems } from '../../../activity/activityItems';
import { ALEX, fakeEvent, JORDAN } from '../../../activity/digest/digest.fixtures';
import type { AccessNow } from '../../../activity/digest/rewind';
import type { EntityActivityState } from '../useEntityActivity';
import { selectionStore } from '../../../selection/selectionStore';

const WINDOW = { since: '2026-11-27T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const SYSTEM = { id: '0oaFAKEsystem', type: 'SystemPrincipal', displayName: 'Okta System' };
const FINANCE = { id: '00gFAKEfinance', type: 'UserGroup', displayName: 'Finance – AP' };
const SALES = { id: '00gFAKEsales', type: 'UserGroup', displayName: 'Sales – West' };
const NETSUITE = { id: '0oaFAKEnetsuite', type: 'AppInstance', alternateId: 'NetSuite' };
const SALESFORCE = { id: '0oaFAKEsalesforce', type: 'AppInstance', alternateId: 'Salesforce' };
const RULE = { debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKEfinance' } } };

const events = [
  fakeEvent({
    published: '2026-12-03T10:02:00.000Z',
    eventType: 'group.user_membership.add',
    actor: SYSTEM,
    target: [ALEX, FINANCE],
    ...RULE,
  }),
  fakeEvent({
    published: '2026-12-03T10:02:00.000Z',
    eventType: 'application.user_membership.add',
    actor: SYSTEM,
    target: [ALEX, NETSUITE],
  }),
  fakeEvent({
    published: '2026-12-03T09:30:00.000Z',
    eventType: 'user.mfa.factor.reset_all',
    actor: JORDAN,
    target: [ALEX],
  }),
  fakeEvent({
    published: '2026-11-30T14:20:00.000Z',
    eventType: 'application.user_membership.remove',
    actor: JORDAN,
    target: [ALEX, SALESFORCE],
  }),
  fakeEvent({
    published: '2026-11-30T14:20:00.000Z',
    eventType: 'group.user_membership.remove',
    actor: JORDAN,
    target: [ALEX, SALES],
  }),
];

const state: EntityActivityState = {
  kind: 'ready',
  items: toActivityItems(events, { viewpoint: 'user', subjectId: ALEX.id }),
  next: null,
  window: WINDOW,
  readFrom: WINDOW.since,
  reading: null,
  stopped: null,
  leftOut: null,
  category: null,
};

const NOW: AccessNow = {
  groups: [
    { id: '00gFAKEeveryone', name: 'Everyone' },
    { id: FINANCE.id, name: 'Finance – AP' },
  ],
  apps: [
    { id: '0oaFAKEslack', name: 'Slack' },
    { id: NETSUITE.id, name: 'NetSuite' },
  ],
  grantsByGroup: { [FINANCE.id]: [{ id: NETSUITE.id, name: 'NetSuite' }] },
};

/** The row naming one group or app. */
const rowOf = (canvas: ReturnType<typeof within>, name: string) =>
  within(canvas.getByText(name, { selector: 'li *' }).closest('li') as HTMLElement);

/**
 * A leaver's offboarding: seven groups removed by a workflow over five hours —
 * more than one stop at this width — then the account deactivated.
 */
const LEAVER_GROUPS = [
  'Benefits',
  'Expenses',
  'Finance – AP',
  'Okta Admins – Read only',
  'Payroll',
  'Sales – West',
  'VPN Users',
].map((name, i) => ({
  id: `00gFAKEleaver${i}`,
  type: 'UserGroup',
  displayName: name,
}));
const leaverEvents = [
  fakeEvent({
    published: '2026-12-03T15:00:00.000Z',
    eventType: 'user.lifecycle.deactivate',
    actor: JORDAN,
    target: [ALEX],
  }),
  ...LEAVER_GROUPS.map((group, i) =>
    fakeEvent({
      published: new Date(Date.parse('2026-12-03T09:00:00.000Z') + i * 50 * 60_000).toISOString(),
      eventType: 'group.user_membership.remove',
      actor: JORDAN,
      target: [ALEX, group],
    }),
  ).reverse(),
  fakeEvent({
    published: '2026-11-28T10:00:00.000Z',
    eventType: 'group.user_membership.add',
    actor: SYSTEM,
    target: [ALEX, LEAVER_GROUPS[5]],
    ...RULE,
  }),
];
const leaverState: EntityActivityState = {
  ...state,
  items: toActivityItems(leaverEvents, { viewpoint: 'user', subjectId: ALEX.id }),
} as EntityActivityState;
const LEAVER_NOW: AccessNow = {
  groups: [{ id: '00gFAKEeveryone', name: 'Everyone' }],
  apps: [],
  grantsByGroup: {},
};

/**
 * Access rewind: today's groups and apps, replayed backwards through the
 * changes read. Sample person and placeholder ids.
 */
const meta = {
  title: 'Components/App screens/Activity/AboutPicture',
  component: AboutPicture,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: {
    name: 'Alex Rivera',
    state,
    now: NOW,
    ruleNames: new Map([['0prFAKEfinance', 'Finance Dept']]),
  },
  beforeEach: () => {
    // The basket is a module singleton that outlives one story.
    selectionStore.clearAll();
    return () => selectionStore.clearAll();
  },
} satisfies Meta<typeof AboutPicture>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before the first change, Alex was in Sales – West and had Salesforce; Finance came later. */
export const Rewind: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Before the first change read' }));
    await expect(rowOf(canvas, 'Sales – West').getByText(/^Removed later: /)).toBeInTheDocument();
    await expect(
      rowOf(canvas, 'Finance – AP').getByText(/^Added later: .+ by rule “Finance Dept”$/),
    ).toBeInTheDocument();
    await expect(rowOf(canvas, 'Salesforce').getByText(/^Unassigned later: /)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Latest group change' }));
    const grants = within(
      canvas.getByText('Today Finance – AP grants').closest('li') as HTMLElement,
    );
    await expect(grants.getByText('NetSuite')).toBeInTheDocument();
    await expect(rowOf(canvas, 'Finance – AP').getByText('Added here')).toBeInTheDocument();
    await expect(canvas.getAllByText(/by rule “Finance Dept”/).length).toBeGreaterThan(0);
  },
};

/**
 * *Latest group removals* selects the whole run of removals however many stops
 * it draws as: every removed group reads *Removed here*, and the *Removed here* pill then
 * *Select all shown* puts them in the selection for a new hire's *Add to groups*.
 */
export const LatestGroupRemovals: Story = {
  args: { state: leaverState, now: LEAVER_NOW },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Latest group removals' }));
    await expect(canvas.getByRole('slider').getAttribute('aria-valuetext')).toMatch(
      /Groups: 7 changes/,
    );
    const groups = within(canvas.getByRole('region', { name: /^Groups at / }));
    await expect(groups.getAllByText('Removed here', { selector: 'li *' })).toHaveLength(7);
    await userEvent.click(groups.getByRole('button', { name: 'Select' }));
    await userEvent.click(groups.getByRole('button', { name: 'Removed here' }));
    await userEvent.click(groups.getByRole('button', { name: 'Select all shown' }));
    await expect(groups.getByText(/7 selected/)).toBeInTheDocument();
    await expect(groups.getByRole('checkbox', { name: 'Select Payroll' })).toBeChecked();
  },
};

const CONTRACTORS = { id: '00gFAKEcontractors', type: 'UserGroup', displayName: 'Contractors' };
const PAYROLL = LEAVER_GROUPS[4];
/**
 * The run with two adds in it: a rule puts Payroll back halfway through, and
 * Contractors is added five minutes after the last removal — close enough that
 * the plot draws it in the same cluster.
 */
const interleavedState: EntityActivityState = {
  ...state,
  items: toActivityItems(
    [
      leaverEvents[0],
      fakeEvent({
        published: '2026-12-03T14:05:00.000Z',
        eventType: 'group.user_membership.add',
        actor: JORDAN,
        target: [ALEX, CONTRACTORS],
      }),
      ...leaverEvents.slice(1, 3),
      fakeEvent({
        published: '2026-12-03T12:40:00.000Z',
        eventType: 'group.user_membership.add',
        actor: SYSTEM,
        target: [ALEX, PAYROLL],
        ...RULE,
      }),
      ...leaverEvents.slice(3),
    ],
    { viewpoint: 'user', subjectId: ALEX.id },
  ),
} as EntityActivityState;

/**
 * The run selects its seven removals and nothing else: Payroll, removed and put
 * back by a rule inside the run, reads *Changed back here*; Contractors, added
 * just after, reads *Added later*. *Removed here* then *Select all shown* ticks
 * the six groups the person lost, and neither add.
 */
export const RemovalRunWithAdds: Story = {
  args: {
    state: interleavedState,
    now: {
      ...LEAVER_NOW,
      groups: [
        ...(LEAVER_NOW.groups ?? []),
        { id: PAYROLL.id, name: 'Payroll' },
        { id: CONTRACTORS.id, name: 'Contractors' },
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Latest group removals' }));
    await expect(canvas.getByRole('slider').getAttribute('aria-valuetext')).toMatch(
      /Groups: 7 changes/,
    );
    const readout = within(canvas.getByRole('region', { name: 'Selected on the picture' }));
    await expect(readout.queryByRole('button', { name: /details of .*Contractors/ })).toBeNull();
    const groups = within(canvas.getByRole('region', { name: /^Groups at / }));
    await expect(groups.getAllByText('Removed here', { selector: 'li *' })).toHaveLength(6);
    const row = (name: string) =>
      within(groups.getByText(name, { selector: 'li *' }).closest('li') as HTMLElement);
    await expect(row('Payroll').getByText('Changed back here')).toBeInTheDocument();
    await userEvent.click(groups.getByRole('button', { name: 'Select' }));
    await userEvent.click(groups.getByRole('button', { name: 'Removed here' }));
    await userEvent.click(groups.getByRole('button', { name: 'Select all shown' }));
    await expect(groups.getByText(/6 selected/)).toBeInTheDocument();
    await expect(groups.getByRole('checkbox', { name: 'Select Benefits' })).toBeChecked();
    await userEvent.click(groups.getByRole('button', { name: 'All' }));
    await userEvent.click(groups.getByRole('button', { name: /^Show \d+ more$/ }));
    await expect(groups.getByRole('checkbox', { name: 'Select Payroll' })).not.toBeChecked();
    await expect(groups.getByRole('checkbox', { name: 'Select Contractors' })).not.toBeChecked();
    await expect(row('Contractors').getByText(/^Added later: /)).toBeInTheDocument();
  },
};

/** With no group removal read there is no run to jump to, so the jump is not offered. */
export const NoRemovalRead: Story = {
  args: {
    state: {
      ...state,
      items:
        state.kind === 'ready'
          ? state.items.filter((item) => item.eventType !== 'group.user_membership.remove')
          : [],
    } as EntityActivityState,
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Latest group removals' })).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Latest group change' })).toBeInTheDocument();
  },
};

/**
 * A deactivated person opens on their latest change; *Before the latest
 * change* shows what they had just before it.
 */
export const BeforeTheLatestChange: Story = {
  args: { state: leaverState, now: LEAVER_NOW },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('slider').getAttribute('aria-valuetext')).toMatch(/Groups/);
    await userEvent.click(canvas.getByRole('button', { name: 'Before the latest change' }));
    await expect(canvas.getByRole('slider').getAttribute('aria-valuetext')).toMatch(
      /Nothing selected$/,
    );
  },
};

/**
 * A category read of memberships alone: groups still rewind, and apps are
 * withheld — their changes were left out of the read, so no moment of them is
 * stated.
 */
export const KindLeavesAppsOut: Story = {
  args: {
    state: {
      ...state,
      items: state.kind === 'ready' ? state.items.filter((item) => item.kind === 'membership') : [],
      category: { kind: 'membership', at: 'okta' },
    } as EntityActivityState,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        'The kind chosen leaves app changes out of the read, so apps at this moment are not stated.',
      ),
    ).toBeInTheDocument();
    await expect(canvas.getByRole('region', { name: 'Selected on the picture' })).toBeVisible();
  },
};

/** Today's apps have not loaded: apps are withheld, groups still rewind. */
export const AppsNotLoaded: Story = {
  args: { now: { ...NOW, apps: null } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Today's apps have not loaded, so they are not rewound."),
    ).toBeInTheDocument();
  },
};
