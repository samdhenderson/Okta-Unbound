import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RuleDetailView from './RuleDetailView';
import { NavigationProvider } from '../../contexts/NavigationContext';
import type { FormattedRule } from '../../../shared/types';
import { useOktaApi, makeUseOktaApiValue } from '../../../../.storybook/mocks/useOktaApi.mock';

const SOURCE = '00rFAKE0000000000002';
const DEST = '00rFAKE0000000000003';
const ENG = '00gFAKE00000000ENG01';
const CON = '00gFAKE00000000CON01';
const VPN = '00gFAKE00000000VPN01';

const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

const source: FormattedRule = {
  id: SOURCE,
  name: 'Engineering by department',
  status: 'ACTIVE',
  condition: 'user.department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: [ENG, CON],
  groupNames: ['Engineering - All', 'Contractors'],
  userAttributes: ['department'],
  created: '2024-01-15T09:00:00.000Z',
  lastUpdated: '2026-06-01T14:30:00.000Z',
};

const destination: FormattedRule = {
  id: DEST,
  name: 'EMEA contractors',
  status: 'ACTIVE',
  condition: 'user.employeeType == "CONTRACTOR"',
  conditionExpression: 'user.employeeType == "CONTRACTOR"',
  groupIds: [VPN],
  groupNames: ['VPN'],
  userAttributes: ['employeeType'],
  created: '2023-03-02T09:00:00.000Z',
  lastUpdated: '2026-05-11T10:00:00.000Z',
};

/** The loaded rules: the source, one destination, and one that already adds Contractors. */
const loaded: FormattedRule[] = [
  source,
  destination,
  {
    ...destination,
    id: '00rFAKE0000000000004',
    name: 'AMER contractors',
    groupIds: [VPN, CON],
  },
];

/** A rule as Okta returns it raw — what the preflight and each edit re-read. */
const raw = (rule: FormattedRule) => ({
  id: rule.id,
  name: rule.name,
  status: rule.status,
  type: 'group_rule',
  conditions: { expression: { value: rule.condition, type: '' } },
  actions: { assignUserToGroups: { groupIds: rule.groupIds } },
});

/** A writable client: each rule reads back as loaded, and the admin is named. */
const writable = (overrides: Record<string, unknown> = {}) =>
  makeUseOktaApiValue({
    getRawGroupRule: fn(async (id: string) => raw(id === DEST ? destination : source)),
    getCurrentUser: fn(async () => ({ kind: 'resolved', email: 'admin@example.com', id: '' })),
    ...overrides,
  });

/** Enter edit mode, move Contractors, choose EMEA contractors and open the confirm. */
async function reviewMove(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: 'Edit groups' }));
  await userEvent.click(canvas.getByRole('button', { name: 'Move Contractors to another rule…' }));
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(body.getByRole('radio', { name: 'Move to EMEA contractors' }));
  await userEvent.click(body.getByRole('button', { name: 'Review move' }));
  await body.findByRole('button', { name: 'Move group' });
  return body;
}

/**
 * Moving a target group to another rule, on the rule detail rung: the picker over the
 * loaded rules, the stacked confirm, and the ways the two edits can end. Every write is
 * the mocked client's, so nothing here reaches Okta.
 */
const meta = {
  title: 'Components/App screens/Rules/RuleDetailView/Move a group',
  component: RuleDetailView,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          '**Move to another rule…** from an edit-mode row. The picker filters the rules the ' +
          'tab loaded, sending nothing. The confirm re-reads both rules and stacks the ' +
          'destination’s diff above the source’s, because it is written first; the run adds ' +
          'to the destination and only then removes from the source, so the group is always ' +
          'on at least one rule. A removal Okta did not confirm is named, with **Retry removal**.',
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
    rule: source,
    rules: loaded,
    oktaOrigin: 'https://example.okta.com',
    targetTabId: 1,
    onPreviewImpact: fn(),
    tierOpen: false,
    onTierOpenChange: fn(),
    isConfirmingActivate: false,
    onRequestActivate: fn(),
    onCancelActivate: fn(),
    onConfirmActivate: fn(),
    onRequestDeactivate: fn(),
    onTargetsSaved: fn(),
    onResumeRule: fn(),
    sticky: false,
  },
  argTypes: {
    rules: { description: 'The loaded rules — the move’s destinations. Omitted, no move.' },
    targetTabId: { description: 'The tab the writes go through. `null` offers no edit.' },
  },
  beforeEach: () => {
    useOktaApi.mockReturnValue(writable());
  },
} satisfies Meta<typeof RuleDetailView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The picker: the source is not offered, and the rule that already adds the group is counted. */
export const Picker: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Edit groups' }));
    await userEvent.click(
      canvas.getByRole('button', { name: 'Move Contractors to another rule…' }),
    );
    const body = within(canvasElement.ownerDocument.body);
    await expect(body.getByRole('dialog', { name: 'Move Contractors' })).toBeVisible();
    await expect(body.getAllByRole('radio')).toHaveLength(1);
    await expect(body.getByText('Not offered: 1 already adds to Contractors.')).toBeInTheDocument();
  },
};

/** The confirm: the order sentence, both diffs stacked destination-first, and the cost. */
export const Confirm: Story = {
  play: async ({ canvasElement }) => {
    const body = await reviewMove(canvasElement);
    const dialog = body.getByRole('dialog', { name: 'Move Contractors' });
    await expect(dialog).toBeVisible();
    await expect(
      body.getByText(
        'Adds to EMEA contractors first, then removes from Engineering by department, so nobody is left out of both.',
      ),
    ).toBeInTheDocument();
    const sections = within(dialog).getAllByRole('region');
    await expect(sections.map((s) => s.getAttribute('aria-label'))).toEqual([
      'EMEA contractors',
      'Engineering by department',
    ]);
    await expect(within(sections[0]).getByText('Added')).toBeInTheDocument();
    await expect(within(sections[1]).getByText('Removed')).toBeInTheDocument();
    await expect(body.getByText('Takes 8 requests. Makes 2 changes in Okta.')).toBeInTheDocument();
  },
};

/** Both edits landed: moved, with **Move it back**; the host reloads the rules. */
export const Moved: Story = {
  play: async ({ canvasElement, args }) => {
    const body = await reviewMove(canvasElement);
    await userEvent.click(body.getByRole('button', { name: 'Move group' }));
    await expect(
      await body.findByText(
        'Moved Contractors from Engineering by department to EMEA contractors.',
      ),
    ).toBeInTheDocument();
    await expect(body.getByRole('button', { name: 'Move it back' })).toBeInTheDocument();
    await expect(args.onTargetsSaved).toHaveBeenCalled();
  },
};

/** The addition landed and Okta did not confirm the removal: named, with **Retry removal**. */
export const RemovalUnknown: Story = {
  beforeEach: () => {
    useOktaApi.mockReturnValue(
      writable({
        updateGroupRule: fn(async (ruleId: string, body: Record<string, unknown>) =>
          ruleId === SOURCE
            ? { kind: 'unknown', error: 'Okta did not confirm the change.' }
            : { kind: 'saved', rule: { ...body, id: ruleId, status: 'INACTIVE' } },
        ),
      }),
    );
  },
  play: async ({ canvasElement }) => {
    const body = await reviewMove(canvasElement);
    await userEvent.click(body.getByRole('button', { name: 'Move group' }));
    await expect(
      await body.findByText('Added Contractors to EMEA contractors.'),
    ).toBeInTheDocument();
    await expect(
      body.getByText('Engineering by department: the removal is unknown. Okta didn’t confirm it.'),
    ).toBeInTheDocument();
    await expect(body.getByRole('button', { name: 'Retry removal' })).toBeInTheDocument();
  },
};
