/**
 * The builder rung on a new rule: **Create** is offered only for a draft that carries
 * a name and at least one target group, and a landed create empties the slot.
 *
 * The second case seeds the draft store with an envelope — the shape the envelope
 * section writes (its own interactions are `RuleBuilderView.envelope.test.tsx`'s).
 * Okta is mocked at the facades: the rung's client is a stub, and the create executor
 * the verb host binds (`hooks/ruleEditRun`) answers as Okta would.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RuleBuilderView from './RuleBuilderView';
import { useRuleDrafts, type RuleDraft, type RuleDraftKey } from './useRuleDrafts';
import type { RuleBuilderSaveHost } from './useRuleConditionRun';
import { executeRuleCreate } from '../../../hooks/ruleEditRun';

vi.mock('../../../hooks/ruleEditRun', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../hooks/ruleEditRun')>()),
  executeRuleCreate: vi.fn(),
}));

const KEY: RuleDraftKey = 'new:1';
const EXPRESSION = 'user.department == "Sales"';
const GROUP = '00gFAKE0000000000001';

/** Every client call answers as an unconnected tab; the create never reaches it. */
const api = new Proxy(
  {},
  { get: (_t, key) => (key === 'then' ? undefined : vi.fn().mockResolvedValue(null)) },
) as RuleBuilderSaveHost['api'];

const host: RuleBuilderSaveHost = {
  api,
  targetTabId: 1,
  onWriteSettled: vi.fn(),
  onActivateRule: vi.fn(),
  onOpenRule: vi.fn(),
};

const Harness = ({ draft }: { draft: RuleDraft }) => {
  const drafts = useRuleDrafts([[KEY, draft]]);
  return (
    <RuleBuilderView draftKey={KEY} rule={null} drafts={drafts} saveHost={host} sticky={false} />
  );
};

const strip = () => screen.getByTestId('rule-builder-action-bar');

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(executeRuleCreate).mockResolvedValue({
    kind: 'ran',
    steps: [{ step: 'create', status: 'done' }],
    created: 'created',
    rule: {
      id: '00rFAKE0000000000009',
      name: 'Sales',
      status: 'INACTIVE',
      type: 'group_rule',
      created: '2026-10-04T00:00:00.000Z',
      lastUpdated: '2026-10-04T00:00:00.000Z',
    },
    ruleStatus: 'inactive',
    actor: { kind: 'unavailable', reason: 'failed' },
  });
});

describe('RuleBuilderView — creating a rule', () => {
  it('omits Create for a draft with no name or target group, and says what is missing', () => {
    render(<Harness draft={{ source: EXPRESSION, mode: 'text' }} />);

    expect(within(strip()).queryByRole('button', { name: 'Create' })).toBeNull();
    expect(
      screen.getByText(/A new rule needs a name and at least one target group\./),
    ).toBeInTheDocument();
    expect(within(strip()).getByRole('button', { name: 'Copy expression' })).toBeEnabled();
  });

  it('creates a named, targeted draft through the confirm, then empties the slot', async () => {
    render(
      <Harness
        draft={{ source: EXPRESSION, mode: 'text', envelope: { name: 'Sales', groupIds: [GROUP] } }}
      />,
    );

    await userEvent.click(within(strip()).getByRole('button', { name: 'Create' }));
    const confirm = await screen.findByRole('dialog');
    expect(within(confirm).getByText('Creates the rule Sales.')).toBeInTheDocument();
    expect(
      within(confirm).getByText(
        'Okta creates the rule Inactive. It adds no one until it is activated.',
      ),
    ).toBeInTheDocument();
    expect(executeRuleCreate).not.toHaveBeenCalled();

    await userEvent.click(within(confirm).getByRole('button', { name: 'Create rule' }));

    expect(await screen.findByRole('heading', { name: 'What happened' })).toBeInTheDocument();
    expect(executeRuleCreate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'Sales', groupIds: [GROUP], expression: EXPRESSION }),
    );
    expect(host.onWriteSettled).toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Condition expression' })).toHaveValue('');
  });
});
