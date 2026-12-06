import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupDetailView from './GroupDetailView';
import type { GroupSummary } from '../../../../shared/types';
import { useOktaApi, makeUseOktaApiValue } from '../../../../../.storybook/mocks/useOktaApi.mock';

/** An obviously fake group — no real org data ever ships in a story. */
const group: GroupSummary = {
  id: '00gFAKEGROUP0001',
  name: 'Engineering — All',
  description: 'Everyone in the Engineering org, fed by the department rule.',
  type: 'OKTA_GROUP',
  memberCount: 412,
  hasRules: true,
  ruleCount: 1,
  created: new Date('2024-01-15T09:00:00Z'),
  lastUpdated: new Date('2026-06-01T14:30:00Z'),
};

/** A group small enough that the members roster auto-populates on open. */
const smallGroup: GroupSummary = {
  ...group,
  id: '00gFAKEGROUP0002',
  name: 'Platform Leads',
  memberCount: 6,
  hasRules: false,
  ruleCount: 0,
};

/** The Group Detail view pushed onto the Groups tab's view stack. */
const meta = {
  title: 'Components/App screens/Groups/GroupDetailView',
  component: GroupDetailView,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    // heading-order disabled: the view renders as a page fragment with no app
    // shell above it, so axe sees its section headings without an `h1`.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          'The container half of the Group Detail rung: four panes behind one `Tabs` strip — Members (where it lands), Access, Rules and Insights — none gated behind another, with `activeTab` as page-local state rather than sub-navigation.\n\n' +
          'It owns the read-only loads and hands their state to pure sections. `initialPane` only chooses where a caller lands; nothing costly runs unasked, and the Insights pane leaves its per-member MFA scan armed and un-run.',
      },
    },
  },
  argTypes: {
    group: { description: 'The group to explain; changing its identity re-opens the loads.' },
    targetTabId: { description: 'Connected Okta tab id; reads are disabled when null.' },
    oktaOrigin: { description: 'Org origin behind every "View in Okta" affordance.' },
    onNavigateToRule: { description: 'Deep-links a rule in the Rules tab.' },
    initialPane: { description: 'Which pane the caller asked to land on.' },
    isActive: {
      description: 'Whether the Groups tab is the visible one; hidden defers the loads.',
    },
    onExportGroup: {
      description: 'Opens the Export tab scoped to this group; omitting it omits the action.',
    },
  },
  args: {
    group,
    targetTabId: 42,
    oktaOrigin: 'https://example.okta.com',
    onNavigateToRule: fn(),
    onExportGroup: fn(),
    onCompareGroups: fn(),
    isActive: true,
  },
} satisfies Meta<typeof GroupDetailView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A plain drill-in: the Members pane, with the other three one tap away. */
export const Default: Story = {};

/** Asked for Members — the one pane whose request also runs its analysis, over any budget. */
export const MembersPane: Story = {
  args: { initialPane: 'members' },
};

/** Placeholder members for the selection-bar story — never a real org's. */
const roster = ['Amara Okonkwo', 'Diego Fernández', 'Mei Tanaka', 'Priya Raman', 'Tomás Novak'].map(
  (name, index) => {
    const [firstName, lastName] = name.split(' ');
    const login = `${firstName.toLowerCase()}.${lastName.toLowerCase()}@example.com`;
    return {
      id: `00uFAKEROSTER00000${index}`,
      status: 'ACTIVE',
      profile: { firstName, lastName, email: login, login },
    };
  },
);

/**
 * Members with a roster: press **Select**, tick rows, and the strip crossfades into
 * the selection bar — Set attribute, and Remove from this group behind its More,
 * both on the shared write flow over exactly the ticked rows.
 */
export const MembersWithSelectionBar: Story = {
  args: { initialPane: 'members', group: { ...group, memberCount: roster.length } },
  beforeEach: () => {
    useOktaApi.mockReturnValue(makeUseOktaApiValue({ getAllGroupMembers: fn(async () => roster) }));
  },
};

/** Landed on Access: what membership grants, plus app push. */
export const AccessPane: Story = {
  args: { initialPane: 'access' },
};

/** Landed on Rules: the two rule relationships, listed apart. */
export const RulesPane: Story = {
  args: { initialPane: 'rules' },
};

/** Landed on Insights, whose MFA scan stays armed and un-run until asked. */
export const InsightsPane: Story = {
  args: { initialPane: 'insights' },
};

/** A small group, where the roster is inside the auto-load budget. */
export const SmallGroup: Story = {
  args: { group: smallGroup },
};

/** No Okta tab connected: every read is disabled rather than failing quietly. */
export const Disconnected: Story = {
  args: { targetTabId: null },
};

/** No export wired by the host, so the action is omitted rather than shipped disabled. */
export const WithoutExport: Story = {
  args: { onExportGroup: undefined },
};

/** Another top-level tab is on screen: the rung stays mounted and defers its loads. */
export const Inactive: Story = {
  args: { isActive: false },
};

/**
 * The pane strip driven the way a reader drives it: selecting Access moves the
 * body without leaving the rung.
 */
export const SwitchingPanes: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const members = canvas.getByRole('tab', { name: 'Members' });
    await expect(members).toHaveAttribute('aria-selected', 'true');

    await userEvent.click(canvas.getByRole('tab', { name: 'Access' }));
    await expect(canvas.getByRole('tab', { name: 'Access' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(members).toHaveAttribute('aria-selected', 'false');
  },
};
