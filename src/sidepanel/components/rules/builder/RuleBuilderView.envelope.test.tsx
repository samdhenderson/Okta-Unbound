/**
 * The builder rung's envelope: the name and its `n/50` counter, adding and removing
 * target groups, the admin-group preflight at Create (roles block; a 403 is stated as
 * not checked), Create offered once a new rule has a name and a target, a removed
 * target's consequence on the confirm, and the starting text read from the rule as
 * Okta holds it.
 *
 * Okta is mocked at the client: `searchGroups`, `getRawGroupRule`, `runOperation` and
 * the roles request answer as Okta would. Nothing past the confirm is run here; the
 * write sequence is pinned in `ruleEditRun`'s own tests.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RuleBuilderView from './RuleBuilderView';
import { ruleDraftKey, useRuleDrafts, type RuleDraftKey } from './useRuleDrafts';
import type { RuleBuilderSaveHost } from './useRuleConditionRun';
import type { FormattedRule, OktaGroupRule } from '../../../../shared/types';
import { removalConsequence } from '../../../../shared/rules/ruleTargetFacts';

const NEW_KEY: RuleDraftKey = 'new:1';
const RULE_ID = '00rFAKE0000000000001';
const KEPT = '00gFAKE00000000KEPT1';
const SALES = '00gFAKE0000000SALES1';
const EXPRESSION = 'user.department == "Sales"';

/** The org's groups as `searchGroups` finds them. */
const HITS = [{ id: SALES, name: 'Sales Team', type: 'OKTA_GROUP' }];

/** A roles page, or a refusal, per group id. */
let rolesAnswer: (groupId: string) => { success: boolean; data?: unknown; status?: number };
let rawRule: OktaGroupRule | null;

const client = {
  searchGroups: vi.fn(async () => HITS),
  getRawGroupRule: vi.fn(async () => rawRule),
  makeApiRequest: vi.fn(async (url: string) => {
    const groupId = decodeURIComponent(url.split('/')[4] ?? '');
    return rolesAnswer(groupId);
  }),
  runOperation: vi.fn(
    async <T, R>(_name: string, items: T[], task: (item: T, index: number) => Promise<R>) => ({
      results: await Promise.all(
        items.map(async (item, index) => {
          try {
            return { item, index, status: 'fulfilled' as const, value: await task(item, index) };
          } catch (error) {
            return { item, index, status: 'rejected' as const, error };
          }
        }),
      ),
    }),
  ),
};

/** Every other client call answers as an empty tab. */
const api = new Proxy(client, {
  get: (target, key) =>
    key in target
      ? target[key as keyof typeof target]
      : key === 'then'
        ? undefined
        : vi.fn().mockResolvedValue(null),
}) as unknown as RuleBuilderSaveHost['api'];

const host: RuleBuilderSaveHost = {
  api,
  targetTabId: 1,
  onWriteSettled: vi.fn(),
  onActivateRule: vi.fn(),
  onOpenRule: vi.fn(),
};

const rule: FormattedRule = {
  id: RULE_ID,
  name: 'Engineering',
  status: 'ACTIVE',
  condition: 'department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: [KEPT],
  groupNames: ['Engineering – All'],
  userAttributes: ['department'],
  excludedUserIds: [],
  created: '2026-01-01T00:00:00.000Z',
  lastUpdated: '2026-06-01T00:00:00.000Z',
};

const rawOf = (over: Partial<OktaGroupRule> = {}): OktaGroupRule =>
  ({
    id: RULE_ID,
    name: 'Engineering',
    status: 'ACTIVE',
    type: 'group_rule',
    conditions: {
      expression: { value: 'user.department == "Engineering"', type: 'urn:okta:expression:1.0' },
    },
    actions: { assignUserToGroups: { groupIds: [KEPT] } },
    ...over,
  }) as OktaGroupRule;

const Harness = ({ subject }: { subject: FormattedRule | null }) => {
  const drafts = useRuleDrafts();
  return (
    <RuleBuilderView
      draftKey={subject ? ruleDraftKey(subject.id) : NEW_KEY}
      rule={subject}
      drafts={drafts}
      saveHost={host}
      sticky={false}
    />
  );
};

const strip = () => screen.getByTestId('rule-builder-action-bar');
const nameField = () => screen.getByRole('textbox', { name: 'Name' });

/** Type a group name into the picker and pick the hit. */
async function pickSales() {
  await userEvent.type(screen.getByPlaceholderText('Search groups by name…'), 'sal');
  await userEvent.click(await screen.findByText('Sales Team'));
}

/** Fill a new rule: a name, a condition and the Sales target. */
async function fillNewRule() {
  await userEvent.type(nameField(), 'Sales');
  await userEvent.type(screen.getByRole('textbox', { name: 'Condition expression' }), EXPRESSION);
  await pickSales();
}

beforeEach(() => {
  vi.clearAllMocks();
  rolesAnswer = () => ({ success: true, data: [] });
  rawRule = null;
});

describe('RuleBuilderView — the envelope', () => {
  it('counts the name against Okta’s 50 and flags a longer one', async () => {
    render(<Harness subject={null} />);
    expect(screen.getByText('0/50')).toBeInTheDocument();

    await userEvent.type(nameField(), 'Sales');
    expect(screen.getByText('5/50')).toBeInTheDocument();
    expect(nameField()).not.toHaveAttribute('aria-invalid', 'true');

    await userEvent.type(nameField(), 'x'.repeat(46));
    // Over the limit the field's error replaces the hint, and states the count itself.
    expect(screen.queryByText('51/50')).toBeNull();
    expect(nameField()).toHaveAccessibleDescription(
      'The rule name is 51 characters. Okta allows at most 50.',
    );
  });

  it('adds a target from the picker and removes it again', async () => {
    render(<Harness subject={null} />);
    expect(screen.getByText('0/100')).toBeInTheDocument();

    await pickSales();
    expect(screen.getByText('1/100')).toBeInTheDocument();
    expect(client.searchGroups).toHaveBeenCalledWith('sal');
    // A pick reads nothing: the admin check waits for the confirm.
    expect(client.makeApiRequest).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Remove Sales Team' }));
    expect(screen.getByText('0/100')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Sales Team' })).toBeNull();
  });

  it('offers Create once a new rule has a name, a target and a condition', async () => {
    render(<Harness subject={null} />);
    expect(within(strip()).queryByRole('button', { name: 'Create' })).toBeNull();

    await fillNewRule();

    await userEvent.click(within(strip()).getByRole('button', { name: 'Create' }));
    const confirm = await screen.findByRole('dialog');
    expect(within(confirm).getByText('Creates the rule Sales.')).toBeInTheDocument();
    expect(within(confirm).getByRole('button', { name: 'Create rule' })).toBeInTheDocument();
  });

  it('refuses a target that holds admin roles at the confirm, and offers to remove it', async () => {
    rolesAnswer = () => ({
      success: true,
      data: [{ id: 'ra1', label: 'Read-only Administrator' }],
    });
    render(<Harness subject={null} />);
    await fillNewRule();

    await userEvent.click(within(strip()).getByRole('button', { name: 'Create' }));
    const confirm = await screen.findByRole('dialog');
    expect(
      await within(confirm).findByText(
        'A group this save adds holds admin roles, so nothing will be saved.',
      ),
    ).toBeInTheDocument();
    expect(within(confirm).queryByRole('button', { name: 'Create rule' })).toBeNull();
    expect(client.makeApiRequest).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');

    const findings = screen.getByRole('list', { name: 'Target group findings' });
    expect(within(findings).getByText('Roles read: Read-only Administrator')).toBeInTheDocument();
    expect(within(strip()).queryByRole('button', { name: 'Create' })).toBeNull();

    await userEvent.click(
      within(findings).getByRole('button', { name: 'Remove Sales Team from the target groups' }),
    );
    expect(screen.getByText('0/100')).toBeInTheDocument();
  });

  it('states a 403 on the roles read as not checked, and lets the create go ahead', async () => {
    rolesAnswer = () => ({ success: false, status: 403, error: 'Forbidden' });
    render(<Harness subject={null} />);
    await fillNewRule();

    await userEvent.click(within(strip()).getByRole('button', { name: 'Create' }));
    const confirm = await screen.findByRole('dialog');
    const notChecked =
      'Admin roles on Sales Team: not checked. Okta refused this session’s read of the group’s roles (403).';
    expect(await within(confirm).findByText(notChecked)).toBeInTheDocument();
    expect(within(confirm).getByRole('button', { name: 'Create rule' })).toBeInTheDocument();
  });

  it('states what removing a target does, beside the chips and on the confirm', async () => {
    rawRule = rawOf({ actions: { assignUserToGroups: { groupIds: [KEPT, SALES] } } });
    render(
      <Harness
        subject={{
          ...rule,
          groupIds: [KEPT, SALES],
          groupNames: ['Engineering – All', 'Sales Team'],
        }}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Remove Engineering – All' }));
    const consequence = removalConsequence('Engineering – All');
    expect(screen.getByText(`Removing Engineering – All. ${consequence}`)).toBeInTheDocument();

    // A target change alone does not rest on the unverified condition PUT.
    await userEvent.click(within(strip()).getByRole('button', { name: 'Save' }));
    const confirm = await screen.findByRole('dialog');
    expect(
      await within(confirm).findByText(`Engineering – All — ${consequence}`),
    ).toBeInTheDocument();
  });

  it('starts from the condition Okta holds when the listed rule lacks the raw text', async () => {
    rawRule = rawOf();
    render(<Harness subject={{ ...rule, conditionExpression: undefined }} />);

    const editor = screen.getByRole('textbox', { name: 'Condition expression' });
    await waitFor(() => expect(editor).toHaveValue('user.department == "Engineering"'));
    expect(client.getRawGroupRule).toHaveBeenCalledWith(RULE_ID);
  });

  it('counts the rule’s excluded users and lists them on Review', async () => {
    rawRule = rawOf({
      conditions: {
        ...rawOf().conditions,
        people: { users: { exclude: ['00uFAKE0000000000001', '00uFAKE0000000000002'] } },
      },
    } as Partial<OktaGroupRule>);
    render(<Harness subject={rule} />);

    expect(await screen.findByText('2 excluded users')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByRole('list', { name: 'Excluded users' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide' })).toHaveAttribute('aria-expanded', 'true');
  });
});
