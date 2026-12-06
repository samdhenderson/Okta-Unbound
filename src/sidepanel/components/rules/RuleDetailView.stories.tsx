import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RuleDetailView from './RuleDetailView';
import { NavigationProvider } from '../../contexts/NavigationContext';
import type { FormattedRule } from '../../../shared/types';
import { useOktaApi, makeUseOktaApiValue } from '../../../../.storybook/mocks/useOktaApi.mock';

const GROUP_A = '00g1a2b3c4d5e6f7g8h9';
const GROUP_B = '00g9z8y7x6w5v4u3t2s1';

/**
 * Group chips are `EntityLink`s, which need a navigation host to be openable — without
 * one every chip degrades to plain text, hiding the affordance these stories exist to show.
 */
const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

const rule = (over: Partial<FormattedRule> = {}): FormattedRule => ({
  id: '00rFAKE0000000000001',
  name: 'Engineering – Auto-assign by department',
  status: 'ACTIVE',
  condition: 'user.department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: [GROUP_A, GROUP_B],
  groupNames: ['Engineering – All', 'Slack – Eng Channel'],
  allGroupNamesMap: { [GROUP_A]: 'Engineering – All', [GROUP_B]: 'Slack – Eng Channel' },
  userAttributes: ['department'],
  created: '2024-01-15T09:00:00.000Z',
  lastUpdated: '2026-06-01T14:30:00.000Z',
  ...over,
});

/** The rule detail rung: one rule's condition, targets, conflicts and provenance. */
const meta = {
  title: 'Components/App screens/Rules/RuleDetailView',
  component: RuleDetailView,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          "One rule's condition, targets, conflicts and provenance, as a stack of " +
          '`DetailSection`s with a `RuleActionBar` above them. It fetches nothing — everything ' +
          'shown is already on the `FormattedRule` the list was rendering, which is what lets ' +
          'the tab push this rung straight from a row with no loading state.\n\n' +
          'There is no header here: `RulesTab` keeps one `PageHeader` and feeds it ' +
          '`ruleIdentity`, so this view never repeats the rule’s name, status, id or counts. In ' +
          'the explorer that header is absent and these stories start at the strip.',
      },
    },
  },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={navigationHandlers}>
        <div className="p-(--sp-gutter)">
          <Story />
        </div>
      </NavigationProvider>
    ),
  ],
  args: {
    rule: rule(),
    oktaOrigin: 'https://example.okta.com',
    onPreviewImpact: fn(),
    tierOpen: false,
    onTierOpenChange: fn(),
    isLifecycleLoading: false,
    isConfirmingActivate: false,
    onRequestActivate: fn(),
    onCancelActivate: fn(),
    onConfirmActivate: fn(),
    onRequestDeactivate: fn(),
    onTargetsSaved: fn(),
    onResumeRule: fn(),
    // Nothing scrolls in a story, so the strip renders at its resting geometry.
    sticky: false,
  },
  argTypes: {
    rule: { description: 'The rule being browsed.' },
    oktaOrigin: { description: 'Okta org origin, for the Admin Console rules-page link.' },
    onPreviewImpact: {
      description: 'Opens the impact preview. Omitted when the rule targets no groups.',
    },
    tierOpen: { description: 'Whether the strip’s disclosure tier is open.' },
    sticky: {
      description: 'Pin the strip below the header. `false` in stories — nothing scrolls.',
    },
  },
} satisfies Meta<typeof RuleDetailView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An active rule with two named target groups. */
export const Default: Story = {};

/** Every target resolved: an openable chip whose copy control names the id, not the group. */
export const NamedTargetGroups: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Open group Engineering – All' }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: `Copy group id ${GROUP_A}` }),
    ).toBeInTheDocument();
  },
};

/**
 * The same rule with no names resolved: the gap is stated, the raw id sits in the
 * identifier register rather than where a name belongs, and the group still opens by id.
 */
export const UnresolvedTargetGroups: Story = {
  args: { rule: rule({ groupNames: undefined, allGroupNamesMap: {} }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText('Group name not loaded')).toHaveLength(2);
    // No chip presents the id as a name; the "Group name not loaded" count pins that.
    await expect(
      canvas.getAllByRole('button', { name: /^Group name not loaded — open group 00g/ }),
    ).toHaveLength(2);
  },
};

/**
 * A target group that no longer exists — *nothing left to name*, as against
 * `UnresolvedTargetGroups`, where the name simply has not been learned. It carries a
 * warning's weight because `missingGroupIds` is only set off a complete group walk.
 */
export const MissingTargetGroup: Story = {
  args: {
    rule: rule({
      groupNames: ['Engineering – All', GROUP_B],
      allGroupNamesMap: { [GROUP_A]: 'Engineering – All' },
      missingGroupIds: [GROUP_B],
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Group no longer exists')).toBeInTheDocument();
    // Said once in the chip and once in the section's description, so the fact is
    // legible whether the reader is scanning the list or reading the sentence.
    await expect(canvas.getByText(/One target no longer exists/)).toBeInTheDocument();
    // The surviving target is unaffected and still openable.
    await expect(
      canvas.getByRole('button', { name: 'Open group Engineering – All' }),
    ).toBeInTheDocument();
  },
};

/** A condition naming a group by id: the literal is replaced by the chip it resolves to. */
export const ConditionNamesAGroup: Story = {
  args: {
    rule: rule({
      condition: `isMemberOfAnyGroup("${GROUP_A}")`,
      conditionExpression: `isMemberOfAnyGroup("${GROUP_A}")`,
    }),
  },
};

/** A rule that assigns to no groups: the finding is stated, and *Preview impact* is absent. */
export const NoTargetGroups: Story = {
  args: { rule: rule({ groupIds: [], groupNames: [] }), onPreviewImpact: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/assigns to no groups/)).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Preview impact' })).not.toBeInTheDocument();
  },
};

/** A detected conflict against another loaded rule, with its severity and reason. */
export const WithConflicts: Story = {
  args: {
    rule: rule({
      conflicts: [
        {
          rule1: { id: '00rFAKE0000000000001', name: 'Engineering – Auto-assign by department' },
          rule2: { id: '00rFAKE0000000000002', name: 'Contractors – Auto-assign by department' },
          reason: 'Both rules assign users to "Engineering – All" based on overlapping conditions.',
          severity: 'high',
          affectedGroups: [GROUP_A],
        },
      ],
    }),
  },
};

/** The strip's tier open, over the rule's content. */
export const TierOpen: Story = {
  args: { tierOpen: true },
};

/** No org origin, so the "In Okta" section is absent rather than rendering a dead link. */
export const WithoutOktaOrigin: Story = {
  args: { oktaOrigin: null },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByRole('link', { name: /Open the rules page/ }),
    ).not.toBeInTheDocument();
  },
};

/** An obviously fake subject — the whole user the two-leg load returns. */
const subjectUser = {
  id: '00uFAKESUBJECT01',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    department: 'Engineering',
  },
};

/**
 * *Check user* picked and loaded: the "Check user" section between "When"
 * and "Then add to groups", the headline over the ledger, one row per target,
 * and the raw well's footer now stating the condition's verdict.
 */
export const CheckedUser: Story = {
  args: { targetTabId: 1 },
  beforeEach: () => {
    useOktaApi.mockReturnValue(
      makeUseOktaApiValue({
        makeApiRequest: fn(async () => ({ success: true, data: [subjectUser], headers: {} })),
        loadQualificationSubject: fn(async () => ({
          ok: true,
          user: subjectUser,
          groups: [{ id: GROUP_A, type: 'OKTA_GROUP', profile: { name: 'Engineering – All' } }],
        })),
      }),
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole('button', { name: 'Check user' }));
    await userEvent.type(body.getByPlaceholderText('Search users...'), 'ada');
    await userEvent.click(await body.findByText('Ada Lovelace'));

    await expect(await canvas.findByText('Qualifies')).toBeInTheDocument();
    await expect(canvas.getByRole('heading', { name: 'Check user' })).toBeInTheDocument();
    await expect(canvas.getByText('Member')).toBeInTheDocument();
    await expect(canvas.getByText('Not a member')).toBeInTheDocument();
  },
};

/** The 360px floor: the condition scrolls inside its own box rather than widening the page. */
export const Narrow: Story = {
  args: {
    rule: rule({
      conditionExpression:
        'user.department == "Engineering" AND user.employeeType == "Full-Time" AND user.countryCode == "GB"',
    }),
  },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
