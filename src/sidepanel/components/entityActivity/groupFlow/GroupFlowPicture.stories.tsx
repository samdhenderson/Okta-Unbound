import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupFlowPicture from './GroupFlowPicture';
import { toActivityItems } from '../../../activity/activityItems';
import { ALEX, fakeEvent, JORDAN } from '../../../activity/digest/digest.fixtures';
import type { EntityActivityState } from '../useEntityActivity';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { selectionStore } from '../../../selection/selectionStore';

const WINDOW = { since: '2026-11-27T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const GROUP = { id: '00gFAKEfinance', type: 'UserGroup', displayName: 'Finance – AP' };
const SYSTEM = { id: '0oaFAKEsystem', type: 'SystemPrincipal', displayName: 'Okta System' };
const BY_RULE = { debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKEfinance' } } };
const person = (n: number) => ({
  id: `00uFAKEp${n}`,
  type: 'User',
  displayName: `Sample Person ${n}`,
});

const move = (published: string, verb: 'add' | 'remove', who: object, extra: object = BY_RULE) =>
  fakeEvent({
    published,
    eventType: `group.user_membership.${verb}`,
    actor: SYSTEM,
    target: [who, GROUP],
    ...extra,
  });

const events = [
  move('2026-12-03T10:00:00.000Z', 'remove', ALEX),
  move('2026-12-02T10:00:00.000Z', 'add', ALEX),
  move('2026-12-01T10:00:00.000Z', 'remove', ALEX),
  ...Array.from({ length: 12 }, (_, n) =>
    move(`2026-11-30T14:0${n % 5}:00.000Z`, 'add', person(n)),
  ),
  move('2026-11-29T11:00:00.000Z', 'add', person(20), { actor: JORDAN }),
  move('2026-11-28T10:00:00.000Z', 'add', ALEX),
  fakeEvent({
    published: '2026-11-28T09:00:00.000Z',
    eventType: 'group.application_assignment.add',
    actor: JORDAN,
    target: [GROUP, { id: '0oaFAKEnetsuite', type: 'AppInstance', alternateId: 'NetSuite' }],
  }),
];

const state: EntityActivityState = {
  kind: 'ready',
  items: toActivityItems(events, { viewpoint: 'group', subjectId: GROUP.id }),
  next: null,
  window: WINDOW,
  readFrom: WINDOW.since,
  reading: null,
  stopped: null,
  leftOut: null,
  category: null,
};

/**
 * Who came into a group and who left, by cause, and who went in and out.
 * Sample people and placeholder ids.
 */
const meta = {
  title: 'Components/App screens/Activity/GroupFlowPicture',
  component: GroupFlowPicture,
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
    groupId: GROUP.id,
    name: 'Finance – AP',
    state,
    ruleNames: new Map([['0prFAKEfinance', 'Finance Dept']]),
  },
} satisfies Meta<typeof GroupFlowPicture>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The region one of the picture's lists draws in. */
const list = (canvasElement: HTMLElement, heading: string | RegExp) =>
  within(within(canvasElement).getByRole('region', { name: heading }));

/** A rule run of twelve, an admin's add, and Alex going in and out. */
export const Flow: Story = {
  play: async ({ canvasElement }) => {
    const bouncing = list(canvasElement, 'In and out more than once');
    await expect(
      bouncing.getByRole('button', { name: 'Open user Alex Rivera' }),
    ).toBeInTheDocument();
    await expect(
      bouncing.getByText(
        /^Added 2 times, removed 2 times; last removed .+ by rule “Finance Dept”$/,
      ),
    ).toBeInTheDocument();
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Busiest hour' }));
    // The jump selects the run it names, not the time beside it.
    await expect(
      within(canvasElement).getByRole('slider', { name: /Who came into Finance – AP/ }),
    ).toHaveAttribute('aria-valuetext', expect.stringMatching(/12 added by rule “Finance Dept”/));
    const day = list(canvasElement, /^Moved in or out on /);
    await expect(day.getByRole('button', { name: 'Open rule Finance Dept' })).toBeInTheDocument();
    await expect(day.getByText('12 added')).toBeInTheDocument();
    // A cause does not tick: nothing in the day's list goes in the selection.
    await expect(day.queryByRole('button', { name: 'Select' })).toBeNull();
  },
};

/** Select mode ticks a person moved in and out into the selection. */
export const TickAPerson: Story = {
  play: async ({ canvasElement }) => {
    const bouncing = list(canvasElement, 'In and out more than once');
    await userEvent.click(bouncing.getByRole('button', { name: 'Select' }));
    await userEvent.click(bouncing.getByRole('checkbox', { name: 'Select Alex Rivera' }));
    await expect(bouncing.getByRole('checkbox', { name: 'Select Alex Rivera' })).toBeChecked();
  },
};

/** A rule the org snapshot does not hold: linked by id, its name stated as not loaded. */
export const RuleNameNotLoaded: Story = {
  args: { ruleNames: new Map() },
  play: async ({ canvasElement }) => {
    const day = list(canvasElement, /^Moved in or out on /);
    await expect(day.getByText('Rule name not loaded')).toBeInTheDocument();
  },
};
