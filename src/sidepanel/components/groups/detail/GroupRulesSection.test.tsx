import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GroupRulesSection from './GroupRulesSection';
import { selectionStore } from '../../../selection/selectionStore';
import type { FormattedRule } from '../../../../shared/types';

const ASSIGNS = 'Assigns members into this group';
const REFERENCES = 'References this group in a condition';

/**
 * Both lists take the full `FormattedRule` — the shape `RuleCard` renders. No
 * assertion below depends on the extra fields except where stated.
 */
const rule = (
  over: Partial<FormattedRule> & Pick<FormattedRule, 'id' | 'name'>,
): FormattedRule => ({
  status: 'ACTIVE',
  condition: 'department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: ['00gFAKE1'],
  userAttributes: ['department'],
  created: '2024-01-01T00:00:00.000Z',
  lastUpdated: '2025-01-01T00:00:00.000Z',
  ...over,
});

const base = {
  assigningRules: [rule({ id: 'r1', name: 'All Engineers' })],
  assigningStatus: 'done' as const,
  assigningFailure: null,
  referencingRules: [rule({ id: 'r2', name: 'Contractors gate', status: 'INACTIVE' })],
  referencingStatus: 'done' as const,
  referencingFailure: null,
};

/** The list under a given sub-heading, so the two axes can be asserted apart. */
function listUnder(heading: string) {
  const block = screen.getByText(new RegExp(`^${heading}`)).parentElement as HTMLElement;
  return within(block);
}

describe('GroupRulesSection', () => {
  // The basket is a module singleton that outlives a render — clear it so one test's
  // ticks cannot leak a checked row into the next.
  beforeEach(() => {
    selectionStore.clearAll();
  });

  it('lists the two rule relationships separately rather than summing them', async () => {
    render(<GroupRulesSection {...base} />);

    expect(listUnder(ASSIGNS).getByText('All Engineers')).toBeInTheDocument();
    expect(listUnder(ASSIGNS).queryByText('Contractors gate')).not.toBeInTheDocument();

    expect(listUnder(REFERENCES).getByText('Contractors gate')).toBeInTheDocument();
    expect(listUnder(REFERENCES).queryByText('All Engineers')).not.toBeInTheDocument();
  });

  it('counts each list independently in its heading', () => {
    render(
      <GroupRulesSection
        {...base}
        assigningRules={[rule({ id: 'r1', name: 'A' }), rule({ id: 'r3', name: 'B' })]}
      />,
    );

    expect(screen.getByText(`${ASSIGNS} (2)`)).toBeInTheDocument();
    expect(screen.getByText(`${REFERENCES} (1)`)).toBeInTheDocument();
  });

  it('shows a distinct empty message per axis', () => {
    render(<GroupRulesSection {...base} assigningRules={[]} referencingRules={[]} />);

    expect(screen.getByText(/No rule assigns users to this group/)).toBeInTheDocument();
    expect(screen.getByText(/No rule condition references this group by id/)).toBeInTheDocument();
  });

  /*
    The empty state must not grow a second copy of the strip's *Create feeding
    rule* verb (I-013): creating a rule has no symmetric undo, so it belongs in
    the action strip's disclosure tier behind a confirm `Modal`, not inline in a
    section that wires no write at all.
  */
  it('states the empty fact without growing a create control of its own', () => {
    render(<GroupRulesSection {...base} assigningRules={[]} referencingRules={[]} />);

    expect(screen.getByText(/Members are added manually or by app push/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Create/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /rule/i })).not.toBeInTheDocument();
  });

  it('does not overclaim: says name-based references are not detected', () => {
    render(<GroupRulesSection {...base} />);
    expect(screen.getByText(/matching on group name is not listed/)).toBeInTheDocument();
  });

  it('renders a spinner while an axis is still loading', () => {
    render(<GroupRulesSection {...base} referencingStatus="loading" referencingRules={[]} />);
    expect(screen.getAllByText('Loading rules…').length).toBe(1);
    expect(screen.getByText('All Engineers')).toBeInTheDocument();
  });

  it('renders a danger alert for the failing axis only', () => {
    render(
      <GroupRulesSection
        {...base}
        referencingStatus="error"
        referencingFailure={{ code: 'transport' }}
        referencingRules={[]}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The rules that reference this group did not load.',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('The request did not reach Okta.');
    expect(screen.getByText('All Engineers')).toBeInTheDocument();
  });

  it('wires Retry to the failing axis’s own reload', async () => {
    const onRetryAssigning = vi.fn();
    const onRetryReferencing = vi.fn();
    render(
      <GroupRulesSection
        {...base}
        assigningStatus="error"
        assigningFailure={{ code: 'server', status: 502 }}
        assigningRules={[]}
        onRetryAssigning={onRetryAssigning}
        onRetryReferencing={onRetryReferencing}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetryAssigning).toHaveBeenCalledTimes(1);
    expect(onRetryReferencing).not.toHaveBeenCalled();
  });

  it('offers no Retry for a failure a retry cannot change', () => {
    render(
      <GroupRulesSection
        {...base}
        assigningStatus="error"
        assigningFailure={{ code: 'forbidden' }}
        assigningRules={[]}
        onRetryAssigning={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Your admin role does not allow this.');
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  /*
    The row is the jump, and it lands on the rule's own detail rung. The row states
    where the press goes, because it leaves this tab to get there.
  */
  it('deep-links a rule by pressing its row', async () => {
    const onNavigateToRule = vi.fn();
    render(<GroupRulesSection {...base} onNavigateToRule={onNavigateToRule} />);

    await userEvent.click(await screen.findByTitle('Open rule Contractors gate in the Rules tab'));

    expect(onNavigateToRule).toHaveBeenCalledWith('r2');
  });

  it('offers no jump control when no navigation handler is supplied', () => {
    render(<GroupRulesSection {...base} />);
    expect(screen.queryByRole('button', { name: /Open rule/ })).not.toBeInTheDocument();
    expect(screen.getByText('All Engineers')).toBeInTheDocument();
  });

  /*
    The row's own summary — the condition in human-readable form, with no
    interaction needed. The rule's full body lives on the Rules tab's detail rung
    and is covered by `rules/RuleDetailView.test.tsx`.
  */
  it("shows each rule's condition on the row, with nothing to open first", () => {
    render(<GroupRulesSection {...base} />);

    expect(listUnder(ASSIGNS).getByText('department == "Engineering"')).toBeInTheDocument();
  });

  /*
    This section cannot activate or deactivate a rule, so it renders no control that
    would — not a disabled one, and not one that swallows the click. "The row renders
    no verbs" is the property, not "the verbs happen to be elsewhere today".
  */
  it('renders no write verb it cannot perform', () => {
    render(<GroupRulesSection {...base} onNavigateToRule={vi.fn()} />);

    expect(screen.queryByRole('button', { name: /Deactivate/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Activate/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Open rule/ }).length).toBe(2);
  });

  /*
    The read-only `When` line under the row: no disclosure to open, no navigation,
    and the *expression* on screen. The two strings differ deliberately —
    `user.department == "Engineering"` is the expression, `department ==
    "Engineering"` the summary — so this cannot pass on the row's own text.
  */
  it('states the condition expression in place, with no press and no tab change', () => {
    const onNavigateToRule = vi.fn();
    render(<GroupRulesSection {...base} onNavigateToRule={onNavigateToRule} />);

    expect(listUnder(ASSIGNS).getByText('user.department == "Engineering"')).toBeInTheDocument();
    expect(listUnder(REFERENCES).getByText('user.department == "Engineering"')).toBeInTheDocument();
    expect(onNavigateToRule).not.toHaveBeenCalled();
  });

  /*
    The line reuses the shared `RuleExpressionText`, which is what makes a group id
    inside a condition readable as the group. Asserted on the *named* output so a
    regression to plain text fails here.
  */
  it('resolves a group id inside the condition to its name', () => {
    render(
      <GroupRulesSection
        {...base}
        referencingRules={[
          rule({
            id: 'r9',
            name: 'Contractors gate',
            conditionExpression: 'isMemberOfAnyGroup("00gFAKE1")',
            allGroupNamesMap: { '00gFAKE1': 'Engineering — Platform' },
          }),
        ]}
      />,
    );

    const references = listUnder(REFERENCES);
    expect(references.getByText('Engineering — Platform')).toBeInTheDocument();
    expect(references.queryByText(/00gFAKE1/)).not.toBeInTheDocument();
  });

  /* The inline answer must not grow a control the section cannot back. */
  it('adds no control alongside the inline condition', () => {
    render(<GroupRulesSection {...base} />);

    // The one control is the section's Select (how its rows are ticked), in the
    // section header — nothing beside a condition.
    expect(screen.getAllByRole('button')).toEqual([screen.getByRole('button', { name: 'Select' })]);
  });

  it("shows each rule's status in the panel's one word for it", () => {
    render(<GroupRulesSection {...base} />);
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Inactive')).toBeInTheDocument();
  });

  /*
    Selection is shared with the Rules tab through `{kind: 'rule', id}` in the basket
    (`selectionStore`'s module header). Ticking a rule here must reach the same entry a
    rule ticked on the other rung would land on — asserted by ticking one row and reading
    the checkbox's own checked state back, which is all this section can observe of a
    basket it does not render a count for.
  */
  it('ticks a rule into the shared selection basket', async () => {
    render(<GroupRulesSection {...base} />);

    const checkbox = screen.getByRole('checkbox', { name: 'Select All Engineers' });
    expect(checkbox).not.toBeChecked();

    await userEvent.click(checkbox);

    expect(checkbox).toBeChecked();
  });

  /*
    A rule appearing under both axes (assigns into the group *and* is referenced by
    another condition naming it) must resolve to the same pick wherever it is ticked —
    the union-of-both-lists fix `useRungSelection` is handed here for exactly this case.
  */
  it('resolves one rule ticked consistently when it appears under both headings', async () => {
    const shared = rule({ id: 'r7', name: 'Shared rule' });
    render(<GroupRulesSection {...base} assigningRules={[shared]} referencingRules={[shared]} />);

    const checkboxes = screen.getAllByRole('checkbox', { name: 'Select Shared rule' });
    expect(checkboxes).toHaveLength(2);

    await userEvent.click(checkboxes[0]);

    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).toBeChecked();
  });
});
