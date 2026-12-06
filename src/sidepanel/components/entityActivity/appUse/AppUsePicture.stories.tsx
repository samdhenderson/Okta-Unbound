import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import AppUsePicture from './AppUsePicture';
import { toActivityItems } from '../../../activity/activityItems';
import { ALEX, fakeEvent, JORDAN, SLACK_APP } from '../../../activity/digest/digest.fixtures';
import type { EntityActivityState } from '../useEntityActivity';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { selectionStore } from '../../../selection/selectionStore';

const WINDOW = { since: '2026-11-27T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const SAM = { id: '00uFAKEsam', type: 'User', displayName: 'Sam Okafor' };
const RIO = { id: '00uFAKErio', type: 'User', displayName: 'Rio Tanaka' };

const sso = (published: string, actor: object, result = 'SUCCESS', reason?: string) =>
  fakeEvent({
    published,
    eventType: 'user.authentication.sso',
    actor,
    outcome: { result, ...(reason ? { reason } : {}) },
    target: [SLACK_APP],
  });

const signIns = [
  sso('2026-12-03T10:00:00.000Z', ALEX),
  sso('2026-12-03T10:02:00.000Z', SAM),
  sso('2026-12-02T09:00:00.000Z', RIO, 'FAILURE', 'User not assigned to app'),
  sso('2026-11-29T09:00:00.000Z', ALEX),
];

const state: EntityActivityState = {
  kind: 'ready',
  items: toActivityItems(
    [
      fakeEvent({
        published: '2026-12-01T12:00:00.000Z',
        eventType: 'application.user_membership.add',
        actor: JORDAN,
        target: [ALEX, SLACK_APP],
      }),
    ],
    { viewpoint: 'app', subjectId: SLACK_APP.id },
  ),
  next: null,
  window: WINDOW,
  readFrom: WINDOW.since,
  reading: null,
  stopped: null,
  leftOut: null,
  category: null,
};

/**
 * Who has an app and who uses it: two reads on request, set against each
 * other. Sample people and placeholder ids.
 */
const meta = {
  title: 'Components/App screens/Activity/AppUsePicture',
  component: AppUsePicture,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={{ group: fn(), app: fn(), user: fn(), rule: fn() }}>
        <Story />
      </NavigationProvider>
    ),
  ],
  beforeEach: () => {
    // The basket is a module singleton that outlives one story.
    selectionStore.clearAll();
    return () => selectionStore.clearAll();
  },
  args: {
    appId: SLACK_APP.id,
    appLabel: 'Slack',
    state,
    knownTotal: 3,
    readLogQueries: fn(async () => [
      {
        key: 'app-sign-ins',
        answer: { outcome: 'read' as const, value: { events: signIns, next: null } },
      },
    ]),
    listAppAssignees: fn(async () => ({
      outcome: 'read' as const,
      value: [
        { id: ALEX.id, userName: 'alex.rivera@example.com', scope: 'USER' },
        { id: JORDAN.id, userName: 'jordan.lee@example.com', scope: 'GROUP' },
        { id: '00uFAKEkai', userName: 'kai.moreno@example.com', scope: 'GROUP' },
      ],
    })),
  },
} satisfies Meta<typeof AppUsePicture>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Both reads made: two assigned people not seen, Sam opening it unassigned, Rio refused. */
export const HasVsUses: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Read sign-ins to Slack' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Read who Slack is assigned to' }));
    const notSeen = within(
      await canvas.findByRole('region', { name: /^Assigned, not seen opening it since / }),
    );
    await expect(notSeen.getByText('2 of 3 people assigned today.')).toBeInTheDocument();
    await expect(
      notSeen.getByRole('button', { name: 'Open user jordan.lee@example.com' }),
    ).toBeInTheDocument();
    await expect(
      notSeen.getByRole('button', { name: 'Open user kai.moreno@example.com' }),
    ).toBeInTheDocument();
    await expect(
      within(canvas.getByRole('region', { name: 'Opened it, not assigned today' })).getByRole(
        'button',
        { name: 'Open user Sam Okafor' },
      ),
    ).toBeInTheDocument();
    await expect(
      within(canvas.getByRole('region', { name: 'Refused, not assigned today' })).getByRole(
        'button',
        { name: 'Open user Rio Tanaka' },
      ),
    ).toBeInTheDocument();
    // A person not seen ticks into the selection.
    await userEvent.click(notSeen.getByRole('button', { name: 'Select' }));
    await userEvent.click(notSeen.getByRole('checkbox', { name: 'Select jordan.lee@example.com' }));
    await expect(
      notSeen.getByRole('checkbox', { name: 'Select jordan.lee@example.com' }),
    ).toBeChecked();
  },
};

/** Nothing read yet: the sign-in lanes are hatched and each read states its cost. */
export const NotRead: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('1 read of the System Log.')).toBeInTheDocument();
    await expect(canvas.getByText('1 read.')).toBeInTheDocument();
  },
};

/** No Okta tab: neither read is offered. */
export const NotConnected: Story = {
  args: { readLogQueries: undefined, listAppAssignees: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /Read/ })).toBeNull();
    await expect(canvas.getAllByText('Not read. Open an Okta tab to read it.')).toHaveLength(2);
  },
};
