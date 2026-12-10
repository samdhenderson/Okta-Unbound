import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { SystemLogEvent } from '../../../shared/schemas/okta';
import { toActivityItems, type ActivityItem } from '../../activity/activityItems';
import { Button } from '../shared';
import ActivityDetailSheet from './ActivityDetailSheet';
import { RuleNamesContext } from './ruleNames';

const ORIGIN = 'https://example.okta.com';

/** The sheet: the section that holds the Close button. It is named by its sentence. */
const sheetOf = (canvas: { getByRole: (role: 'button', o: { name: string }) => HTMLElement }) => {
  const sheet = canvas.getByRole('button', { name: 'Close' }).closest('section');
  if (!sheet) throw new Error('no sheet');
  return sheet;
};

const PRIYA = {
  id: '00uFAKEpriya',
  type: 'User',
  displayName: 'Priya Natarajan',
  alternateId: 'priya.natarajan@example.com',
};
const MARCUS = {
  id: '00uFAKEmarcus',
  type: 'User',
  displayName: 'Marcus Lee',
  alternateId: 'marcus.lee@example.com',
};
const FINANCE_AP = { id: '00gFAKEfinap', type: 'UserGroup', displayName: 'Finance – AP' };
const NETSUITE = { id: '0oaFAKEnetsuite', type: 'AppInstance', displayName: 'NetSuite' };
const LISBON = {
  ipAddress: '192.0.2.77',
  geographicalContext: { city: 'Lisbon', country: 'Portugal' },
  userAgent: { browser: 'CHROMIUM_EDGE', os: 'Windows 11', rawUserAgent: 'Mozilla/5.0' },
};

/** One fake event as an item, from a user page's point of view. */
function itemOf(
  event: Partial<SystemLogEvent> & Pick<SystemLogEvent, 'uuid' | 'eventType'>,
): ActivityItem {
  return toActivityItems([{ published: '2026-12-03T08:14:02.000Z', ...event } as SystemLogEvent], {
    viewpoint: 'user',
    subjectId: PRIYA.id,
  })[0];
}

const SIGN_IN = itemOf({
  uuid: 's1',
  eventType: 'user.authentication.sso',
  actor: PRIYA,
  target: [NETSUITE],
  client: { ...LISBON, zone: 'Office' },
  securityContext: { isp: 'Example ISP', asOrg: 'Example Networks', isProxy: true },
  outcome: { result: 'SUCCESS' },
  transaction: { id: 'YFAKEreq0001' },
  authenticationContext: { externalSessionId: 'idxFAKEsession1' },
  debugContext: {
    debugData: {
      risk: '{level=MEDIUM, reasons=Anomalous Device}',
      behaviors:
        '{New Device=POSITIVE, New IP=NEGATIVE, New Geo-Location=POSITIVE, Velocity=NEGATIVE}',
      threatSuspected: 'false',
      factor: 'Okta Verify',
    },
  },
});

const REFUSED = itemOf({
  uuid: 'r1',
  eventType: 'user.session.start',
  actor: PRIYA,
  client: { ...LISBON, ipAddress: '192.0.2.88' },
  outcome: { result: 'FAILURE', reason: 'INVALID_CREDENTIALS' },
  transaction: { id: 'YFAKEreq0002' },
});

const ADMIN_CHANGE = itemOf({
  uuid: 'a1',
  eventType: 'group.user_membership.add',
  actor: MARCUS,
  target: [PRIYA, FINANCE_AP, NETSUITE],
  client: LISBON,
  outcome: { result: 'SUCCESS' },
  transaction: { id: 'YFAKEreq0003' },
  debugContext: { debugData: { changedAttributes: 'title, department' } },
});

const SYSTEM = itemOf({
  uuid: 'o1',
  eventType: 'group.user_membership.add',
  actor: { id: '0oaFAKEsystem', type: 'SystemPrincipal', displayName: 'Okta System' },
  target: [PRIYA, FINANCE_AP],
  debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKEdeptfin' } },
});

const UNTEMPLATED = itemOf({
  uuid: 'x1',
  eventType: 'application.provision.user.deprovision_failure',
  displayMessage: 'Deprovision user from app failed',
  actor: MARCUS,
  target: [{ id: '0oaFAKEpolicy', type: 'ProvisioningThing', displayName: 'Directory sync' }],
  outcome: { result: 'FAILURE', reason: 'Quota exceeded' },
});

const LONG_NAME = 'Quarterly Financial Reporting and Regional Operations Approvers – EMEA North';
const LONG = itemOf({
  uuid: 'l1',
  eventType: 'group.user_membership.add',
  actor: {
    id: '00uFAKElong',
    type: 'User',
    displayName: 'Alexandria Montgomery-Featherstonehaugh',
    alternateId: 'alexandria.montgomery-featherstonehaugh@subsidiary.example.com',
  },
  target: [PRIYA, { id: '00gFAKElong', type: 'UserGroup', displayName: LONG_NAME }],
  client: LISBON,
  outcome: { result: 'SUCCESS' },
  transaction: { id: 'YFAKEreq0004' },
});

/** The list sits behind the sheet, so the host leaves it room. */
const meta = {
  title: 'Components/App screens/Activity/ActivityDetailSheet',
  component: ActivityDetailSheet,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    viewport: { defaultViewport: 'sidepanelDefault' },
    docs: {
      description: {
        component:
          'One event in a docked bottom sheet: a section named by its sentence, not a dialog, so the list ' +
          'stays usable behind it. A fact the event did not carry is left out, or stated ' +
          '"Not logged" where the spec asks. The row value menu belongs to the caller.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="flex h-170 flex-col justify-end bg-neutral-50">
        <p className="flex-1 p-4 text-xs text-neutral-600" aria-hidden="true">
          The list, behind the sheet.
        </p>
        <Story />
      </div>
    ),
  ],
  args: {
    item: SIGN_IN,
    oktaOrigin: ORIGIN,
    onClose: fn(),
    onStep: fn(),
    onValueMenu: fn(),
    onPivot: fn(),
  },
} satisfies Meta<typeof ActivityDetailSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A sign-in with where it came from and what Okta judged. Closing and stepping call back. */
export const SignInWithRisk: Story = {
  play: async ({ canvas, args }) => {
    const sheet = sheetOf(canvas);
    await expect(sheet).not.toHaveAttribute('aria-modal');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(within(sheet).getByText('Succeeded')).toBeVisible();
    await expect(within(sheet).getByText('Lisbon, Portugal', { exact: false })).toBeVisible();
    await expect(within(sheet).getByText('Medium')).toBeVisible();
    await expect(within(sheet).getByText('Example ISP · Example Networks · Proxy')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Next event' }));
    await expect(args.onStep).toHaveBeenCalledWith(1);
    await userEvent.click(canvas.getByRole('button', { name: 'Previous event' }));
    await expect(args.onStep).toHaveBeenCalledWith(-1);
    await userEvent.click(canvas.getByRole('button', { name: 'More actions for 192.0.2.77' }));
    await expect(args.onValueMenu).toHaveBeenCalledWith(
      'sourceIp',
      '192.0.2.77',
      '192.0.2.77',
      expect.any(HTMLElement),
      undefined,
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Close' }));
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

/** A refused sign-in: the badge, the attempt, Okta's reason; the raw result is in Raw, once. */
export const RefusedSignIn: Story = {
  args: { item: REFUSED },
  play: async ({ canvas, args }) => {
    const sheet = sheetOf(canvas);
    await expect(within(sheet).getAllByText('Refused').length).toBeGreaterThan(0);
    await expect(within(sheet).getByText('· INVALID_CREDENTIALS')).toBeVisible();
    await expect(within(sheet).queryByText('FAILURE')).toBeNull();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Raw' }));
    await expect(within(sheet).getAllByText('FAILURE')).toHaveLength(1);
    // Okta sent no verdicts: nothing says "no risk".
    await expect(within(sheet).queryByText("Okta's verdicts")).toBeNull();
    await userEvent.type(within(sheet).getByRole('button', { name: 'Close' }), '{Escape}');
    await expect(args.onClose).toHaveBeenCalled();
  },
};

/**
 * An admin change with three targets: a person, a group and an app. No bordered Okta buttons
 * sit in the sheet; each value menu is handed its entity's Okta target, and the app has none.
 */
export const AdminChangeSeveralTargets: Story = {
  args: { item: ADMIN_CHANGE },
  play: async ({ canvas, args }) => {
    const sheet = sheetOf(canvas);
    await expect(within(sheet).getAllByText('Person').length).toBeGreaterThan(0);
    await expect(within(sheet).getAllByText('Group').length).toBeGreaterThan(0);
    await expect(within(sheet).getAllByText('App').length).toBeGreaterThan(0);
    await expect(within(sheet).queryByRole('link', { name: /Open in Okta/ })).toBeNull();
    // The actor, the person and the group are handed a target; the app is not.
    for (const [name, okta] of [
      ['Marcus Lee', { type: 'user', id: '00uFAKEmarcus' }],
      ['Priya Natarajan', { type: 'user', id: '00uFAKEpriya' }],
      ['Finance – AP', { type: 'group', id: '00gFAKEfinap' }],
      ['NetSuite', null],
    ] as const) {
      await userEvent.click(
        within(sheet).getByRole('button', { name: `More actions for ${name}` }),
      );
      await expect(args.onValueMenu).toHaveBeenLastCalledWith(
        expect.any(String),
        expect.any(String),
        name,
        expect.any(HTMLElement),
        okta,
      );
    }
  },
};

/** Okta itself, with no client: the source says what it lacks and nothing more. */
export const SystemActorNoClient: Story = {
  args: { item: SYSTEM },
  play: async ({ canvas }) => {
    const sheet = sheetOf(canvas);
    await expect(within(sheet).getAllByText('Not logged')).toHaveLength(2);
    await expect(within(sheet).queryByText('Network')).toBeNull();
    await expect(within(sheet).queryByText('Outcome')).toBeNull();
  },
};

/** An event type with no template: its name and the target's raw type are shown. */
export const UntemplatedType: Story = {
  args: { item: UNTEMPLATED },
  play: async ({ canvas }) => {
    const sheet = sheetOf(canvas);
    await expect(within(sheet).getByText('ProvisioningThing')).toBeVisible();
    await expect(within(sheet).getByText('Directory sync')).toBeVisible();
  },
};

/** No origin the panel can trust: the sheet draws no Okta link at all. */
export const NoOktaOrigin: Story = {
  args: { item: ADMIN_CHANGE, oktaOrigin: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('link', { name: /Open in Okta/ })).toBeNull();
  },
};

/** An actor and a group with long names at 320px: they wrap and nothing scrolls sideways. */
export const LongNames320: Story = {
  args: { item: LONG },
  decorators: [
    (Story) => (
      <div className="w-80">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    const sheet = sheetOf(canvas);
    const edge = sheet.getBoundingClientRect().right;
    for (const el of sheet.querySelectorAll('*')) {
      await expect(el.getBoundingClientRect().right).toBeLessThanOrEqual(edge + 1);
    }
  },
};

/** The collapsed sections open: ids and pivots, then the raw type and the only copy. */
export const SectionsExpanded: Story = {
  args: { item: ADMIN_CHANGE },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByText("This request's events")).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Request and session' }));
    await expect(canvas.getByText('YFAKEreq0003')).toBeVisible();
    await expect(canvas.queryByText('≤ 3 requests')).toBeNull();
    await expect(canvas.getByRole('button', { name: "This request's events" })).toHaveAttribute(
      'title',
      'Up to 3 requests and 3,000 events. Stoppable in the activity bar.',
    );
    await userEvent.click(canvas.getByRole('button', { name: "This request's events" }));
    await expect(args.onPivot).toHaveBeenCalledWith(
      expect.objectContaining({ by: 'transaction', id: 'YFAKEreq0003' }),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Raw' }));
    await expect(canvas.getByText('group.user_membership.add')).toBeVisible();
    await expect(canvas.getByText('SUCCESS')).toBeVisible();
    await expect(canvas.getByText('title, department (values not logged)')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Copy event JSON' })).toBeVisible();
  },
};

/** This pane is already the request's view: that pivot is not offered again. */
export const PivotsOffered: Story = {
  args: {
    item: itemOf({
      ...SIGN_IN.event,
      uuid: 'p1',
    } as SystemLogEvent),
    currentPivot: { by: 'transaction', id: 'YFAKEreq0001' },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Request and session' }));
    await expect(canvas.queryByRole('button', { name: "This request's events" })).toBeNull();
    await expect(canvas.getByRole('button', { name: "This session's events" })).toBeVisible();
    await expect(canvas.getByRole('button', { name: "Priya Natarajan's events" })).toBeVisible();
  },
};

/** The pane can add a link beside the time, such as *Show on picture*, with no band of its own. */
export const WithPaneAction: Story = {
  args: {
    actions: (
      <Button variant="link" size="sm">
        Show on picture
      </Button>
    ),
  },
  play: async ({ canvas }) => {
    const sheet = sheetOf(canvas);
    await expect(within(sheet).getByRole('button', { name: 'Show on picture' })).toBeVisible();
  },
};

/** The sheet over three events, stepped by its own buttons. */
const SteppingSheet = (args: ComponentProps<typeof ActivityDetailSheet>) => {
  const items = [SIGN_IN, REFUSED, ADMIN_CHANGE];
  const [index, setIndex] = useState(1);
  return (
    <ActivityDetailSheet
      {...args}
      item={items[index]}
      canStepPrevious={index > 0}
      canStepNext={index < items.length - 1}
      onStep={(dir) => setIndex((i) => i + dir)}
    />
  );
};

/** Stepping onto the last event disables Next: focus moves to Previous, not to the page. */
export const FocusMovesWhenAStepEnds: Story = {
  render: (args) => <SteppingSheet {...args} />,
  play: async ({ canvas }) => {
    const next = canvas.getByRole('button', { name: 'Next event' });
    next.focus();
    await userEvent.keyboard('{Enter}');
    await expect(next).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Previous event' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('button', { name: 'Previous event' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Next event' })).toHaveFocus();
  },
};

/** The rule that triggered a change is named as the row names it, not by its id. */
export const RuleNamedInEvidence: Story = {
  args: { item: SYSTEM },
  decorators: [
    (Story) => (
      <RuleNamesContext.Provider value={new Map([['0prFAKEdeptfin', 'Dept is Finance']])}>
        <Story />
      </RuleNamesContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('Rule Dept is Finance, recorded by Okta as the trigger.'),
    ).toBeVisible();
  },
};

/** An event with no result shows no outcome section and no outcome word. */
export const NoOutcome: Story = {
  args: { item: itemOf({ uuid: 'n1', eventType: 'group.user_membership.add', actor: MARCUS }) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('Outcome')).toBeNull();
    await expect(canvas.queryByText('Succeeded')).toBeNull();
    await expect(canvas.queryByText('Refused')).toBeNull();
  },
};
