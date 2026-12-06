/**
 * Behaviour tests for the Groups pane.
 *
 * A row's evidence sits behind a disclosure it names ("Show how {group} was
 * granted"), and the proof action is **inside** that disclosure, so a test that
 * presses it opens the row first, exactly as a reader does.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GroupMembershipsList from './GroupMembershipsList';
import { ProgressProvider, useProgress } from '../../contexts/ProgressContext';
import { selectionStore } from '../../selection/selectionStore';
import type { MemberRuleAttribution } from '../../../shared/membership/memberRuleAttribution';
import type { GroupMembership, OktaUser } from '../../../shared/types';

/*
  The basket is a module singleton, so it outlives a `render` and would carry one
  case's picks into the next. Emptying it between cases is test isolation, not a
  weakened assertion.
*/
beforeEach(() => {
  selectionStore.clearAll();
});

const user: OktaUser = {
  id: '00uFAKE1',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    department: 'Engineering',
    title: 'Intern',
  },
};

/**
 * The shape the Users tab actually supplies: a `FormattedRule`, which carries
 * `conditionExpression` and has no `conditions` object at all.
 */
const formattedRuleMembership: GroupMembership = {
  group: {
    id: '00gFAKE1',
    type: 'OKTA_GROUP',
    profile: { name: 'Engineering' },
  },
  membershipType: 'RULE_BASED',
  attribution: 'exact',
  rules: [
    {
      id: '0prFAKE1',
      name: 'Auto-add Engineers',
      status: 'ACTIVE',
      conditionExpression: 'user.department == "Engineering"',
    },
  ],
};

const base = { memberships: [formattedRuleMembership], isLoading: false };

/** Open one row's disclosure, by the name the chevron announces. */
const openRow = (groupName: string) =>
  userEvent.click(screen.getByRole('button', { name: `Show how ${groupName} was granted` }));

/**
 * Every clause sentence the ledger rendered, flattened. A clause is asserted by
 * the sentence it reads as; each sentence is the parent of the bold attribute
 * name at its head.
 */
const clauseSentences = (): string[] =>
  Array.from(document.querySelectorAll('b')).map((bold) =>
    (bold.parentElement?.textContent ?? '').replace(/\s+/g, ' ').trim(),
  );

/**
 * The `path → value` evidence lines the ledger prints under each clause. With a
 * user they are the single statement of what the rule reads.
 */
const evidencePaths = (): string[] =>
  // Found by what they read as — a bare `user.<attribute>` path — never by markup.
  screen.queryAllByText(/^user\.[\w.]+$/).map((node) => node.textContent ?? '');

/** One row's subtree, via the row-identity attribute `ListRow` carries. */
const rowFor = (groupId: string): HTMLElement => {
  const row = document.querySelector<HTMLElement>(`[data-group-id="${groupId}"]`);
  if (!row) throw new Error(`no row rendered for group ${groupId}`);
  return row;
};

describe('GroupMembershipsList', () => {
  it('renders the condition of a rule that only carries `conditionExpression`', async () => {
    render(<GroupMembershipsList {...base} user={user} />);
    await openRow('Engineering');

    expect(clauseSentences()).toContain('department equals "Engineering"');
    expect(screen.getByText('Pass')).toBeInTheDocument();
  });

  it('names the profile attributes a condition reads, from the parsed condition', async () => {
    render(<GroupMembershipsList {...base} user={user} />);
    await openRow('Engineering');

    expect(evidencePaths()).toEqual(['user.department']);
    // The evidence lines are the one statement of reads: no second strip.
    expect(screen.queryByText('Reads')).not.toBeInTheDocument();
  });

  it('keeps the "Reads" strip when there is no user to evaluate against', async () => {
    render(<GroupMembershipsList {...base} />);
    await openRow('Engineering');

    const strip = screen.getByText('Reads').parentElement as HTMLElement;
    expect(within(strip).getByText('department')).toBeInTheDocument();
    expect(evidencePaths()).toEqual([]);
  });

  it('reads an attribute named inside a string literal as text, not as an attribute', async () => {
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={[
          {
            ...formattedRuleMembership,
            rules: [
              {
                ...formattedRuleMembership.rules[0],
                conditionExpression: 'user.department == "user.title"',
              },
            ],
          },
        ]}
      />,
    );
    await openRow('Engineering');

    // One attribute is read; the other is a value the rule compares against.
    expect(evidencePaths()).toEqual(['user.department']);
    expect(clauseSentences()).toContain('department equals "user.title"');
  });

  /**
   * Pinned against a condition that stays genuinely unevaluable: a lookahead,
   * which is outside the linear-time regex engine's subset and is
   * declined rather than approximated whatever group list is handed in.
   */
  it('explains an unevaluable condition neutrally rather than as a failure', async () => {
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={[
          {
            ...formattedRuleMembership,
            rules: [
              {
                ...formattedRuleMembership.rules[0],
                conditionExpression: 'isMemberOfGroupNameRegex("(?=Eng)Eng.*")',
              },
            ],
          },
        ]}
      />,
    );
    await openRow('Engineering');

    expect(screen.getByText('Not evaluated')).toBeInTheDocument();
    expect(screen.queryByText('Fail')).not.toBeInTheDocument();
  });

  /**
   * The deep link is an `EntityLink`, which navigates through `NavigationContext`.
   * Without a provider the chip degrades to plain text, so what is asserted here
   * is that the rule is still named and still identified as a rule.
   */
  it('states the answer on the row and keeps the evidence collapsed until asked', async () => {
    render(<GroupMembershipsList {...base} user={user} />);

    // The answer is one line, always visible.
    expect(screen.getByText('Added by Rule:')).toBeInTheDocument();

    // The evidence is present but collapsed.
    const toggle = screen.getByRole('button', { name: 'Show how Engineering was granted' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(toggle);

    expect(
      screen.getByRole('button', { name: 'Hide how Engineering was granted' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  it('falls back to the raw condition when no user is supplied to explain it against', async () => {
    render(<GroupMembershipsList {...base} />);
    await openRow('Engineering');

    expect(screen.getByText('user.department == "Engineering"')).toBeInTheDocument();
    expect(screen.queryByText('Pass')).not.toBeInTheDocument();
  });

  it('still reads a raw Okta rule shape, which nests the expression under `conditions`', async () => {
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={[
          {
            ...formattedRuleMembership,
            rules: [
              {
                id: '0prFAKE1',
                name: 'Auto-add Engineers',
                status: 'ACTIVE',
                conditions: {
                  expression: { value: 'user.title == "Intern"', type: 'urn:okta:expression:1.0' },
                },
              },
            ],
          },
        ]}
      />,
    );
    await openRow('Engineering');

    expect(clauseSentences()).toContain('title equals "Intern"');
    expect(screen.getByText('Pass')).toBeInTheDocument();
  });

  it('explains every attributed rule, and never captions a guess as the answer', async () => {
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={[
          {
            ...formattedRuleMembership,
            attribution: 'ambiguous',
            rules: [
              {
                id: '0prFAKE1',
                name: 'Auto-add Engineers',
                status: 'ACTIVE',
                conditionExpression: 'user.department == "Engineering"',
              },
              {
                id: '0prFAKE2',
                name: 'On-call rotation',
                status: 'ACTIVE',
                // A lookahead, which the safe regex engine declines;
                // it is the remaining shape of "not evaluated".
                conditionExpression: 'isMemberOfGroupNameRegex("(?=On-call).*")',
              },
            ],
          },
        ]}
      />,
    );
    await openRow('Engineering');

    // The caption is stated once, on the row's source line, rather than repeated
    // per rule. Both rules are named and explained; none is credited, and the
    // count is where "none of these is the answer" survives in visible text.
    expect(screen.getByText('Rule:')).toBeInTheDocument();
    expect(screen.queryByText('Added by Rule:')).not.toBeInTheDocument();
    expect(
      screen.getByText(/Auto-add Engineers, On-call rotation \(2 candidates, unresolved\)/),
    ).toBeInTheDocument();
    expect(screen.getByText('Pass')).toBeInTheDocument();
    expect(screen.getByText('Not evaluated')).toBeInTheDocument();
  });

  it('says a rule carries no condition instead of implying it matches nothing', async () => {
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={[
          {
            ...formattedRuleMembership,
            rules: [{ id: '0prFAKE1', name: 'Auto-add Engineers', status: 'ACTIVE' }],
          },
        ]}
      />,
    );
    await openRow('Engineering');

    expect(screen.getByText(/carries no condition expression/)).toBeInTheDocument();
    expect(screen.queryByText('Fail')).not.toBeInTheDocument();
  });
});

/**
 * This pane holds the user's whole group list, so a rule clause asking whether
 * they are in some *other* group is a question it can answer. These pin that
 * wiring and the two ways it could go wrong: a filtered view must not narrow the
 * context, and a clause the evaluator genuinely declines must stay unevaluated.
 */
describe('GroupMembershipsList — isMemberOf* resolves against the loaded memberships', () => {
  /** The rule-based row, whose condition asks about a group the user is also in. */
  const gatedByPeerGroup: GroupMembership = {
    ...formattedRuleMembership,
    rules: [
      {
        ...formattedRuleMembership.rules[0],
        conditionExpression: 'isMemberOfAnyGroup("00gFAKE2")',
      },
    ],
  };

  /** The peer membership that answers the clause above. */
  const peerGroup: GroupMembership = {
    group: { id: '00gFAKE2', type: 'OKTA_GROUP', profile: { name: 'Ops Handbook' } },
    membershipType: 'DIRECT',
    rules: [],
    attribution: 'exact',
  };

  const renderPane = (memberships: GroupMembership[]) =>
    render(<GroupMembershipsList {...base} user={user} memberships={memberships} />);

  it('resolves a clause about a group the user is in, instead of declining to answer', async () => {
    renderPane([gatedByPeerGroup, peerGroup]);
    await openRow('Engineering');

    const row = within(rowFor('00gFAKE1'));
    expect(row.getByText('Pass')).toBeInTheDocument();
    expect(row.getByText('Rule matches this user')).toBeInTheDocument();
    expect(row.queryByText('Cannot be determined')).not.toBeInTheDocument();
    expect(row.queryByText('Not evaluated')).not.toBeInTheDocument();
  });

  /**
   * Given the user's complete list, a group absent from it is a confident "they
   * are not in it" — reporting that as `fail` is correct only because the list is
   * complete.
   */
  it('reports a group the user is genuinely not in as a fail, not as unknown', async () => {
    renderPane([
      {
        ...formattedRuleMembership,
        rules: [
          {
            ...formattedRuleMembership.rules[0],
            conditionExpression: 'isMemberOfAnyGroup("00gFAKEabsent")',
          },
        ],
      },
      peerGroup,
    ]);
    await openRow('Engineering');

    const row = within(rowFor('00gFAKE1'));
    expect(row.getByText('Fail')).toBeInTheDocument();
    expect(row.getByText('Rule does not match')).toBeInTheDocument();
  });

  /**
   * The context is built from `memberships`, never from the filtered `visible`
   * list: a subset would report a group the user really is in as a failed clause.
   */
  it('does not narrow the context when a filter hides the group a clause asks about', async () => {
    renderPane([gatedByPeerGroup, peerGroup]);

    await userEvent.type(screen.getByLabelText('Filter group memberships'), 'engineering');
    expect(screen.queryByRole('heading', { name: 'Ops Handbook' })).not.toBeInTheDocument();

    await openRow('Engineering');

    // Out of view is not out of the group.
    expect(within(rowFor('00gFAKE1')).getByText('Pass')).toBeInTheDocument();
  });

  /** Same for a source-bucket pill, which narrows the list a different way. */
  it('does not narrow the context when a bucket pill hides that group', async () => {
    renderPane([gatedByPeerGroup, peerGroup]);

    await userEvent.click(screen.getByRole('button', { name: 'Rule' }));
    expect(screen.queryByRole('heading', { name: 'Ops Handbook' })).not.toBeInTheDocument();

    await openRow('Engineering');

    expect(within(rowFor('00gFAKE1')).getByText('Pass')).toBeInTheDocument();
  });

  /**
   * A group list answers `isMemberOf*`, including the regex variant —
   * but not a pattern outside the safe engine's subset, so this one declines, with
   * the reason spelled out and never as a failure.
   */
  it('still declines a clause no group list could answer', async () => {
    renderPane([
      {
        ...formattedRuleMembership,
        rules: [
          {
            ...formattedRuleMembership.rules[0],
            conditionExpression: 'isMemberOfGroupNameRegex("(?=Ops).*")',
          },
        ],
      },
      peerGroup,
    ]);
    await openRow('Engineering');

    const row = within(rowFor('00gFAKE1'));
    expect(row.getByText('Not evaluated')).toBeInTheDocument();
    expect(row.getByText('Cannot be determined')).toBeInTheDocument();
    expect(row.queryByText('Fail')).not.toBeInTheDocument();
  });
});

/**
 * The row's verdict badge. `membershipVerdict.test.ts` pins the mapping itself;
 * these pin that the badge reaches the reader.
 */
describe('GroupMembershipsList — the row says one thing about provenance', () => {
  it('wears one verdict badge for the membership', () => {
    render(<GroupMembershipsList {...base} user={user} />);

    // Scoped to the row: "Rule" is also a filter pill in the pane header.
    expect(within(rowFor('00gFAKE1')).getByText('Rule')).toBeInTheDocument();
  });

  it('never shows the raw membership enum or a second group-type badge', () => {
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={[
          {
            ...formattedRuleMembership,
            group: { id: '00gFAKE9', type: 'APP_GROUP', profile: { name: 'Salesforce Users' } },
            rules: [],
          },
        ]}
      />,
    );

    const row = within(rowFor('00gFAKE9'));
    expect(row.queryByText('RULE BASED')).not.toBeInTheDocument();
    expect(row.queryByText('APP_GROUP')).not.toBeInTheDocument();
    // Group type is only interesting when it explains the source, which the
    // `App` verdict already does.
    expect(row.getByText('App')).toBeInTheDocument();
  });

  it('marks the group being browsed elsewhere rather than repeating its name', () => {
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        currentGroupId={formattedRuleMembership.group.id}
      />,
    );

    expect(screen.getByText('On page')).toBeInTheDocument();
  });
});

/**
 * The pane's accounting line and its filters. The summary is the one number a
 * reader is invited to trust, so what it must never do is drop a category.
 */
describe('GroupMembershipsList — the pane header', () => {
  const memberships: GroupMembership[] = [
    formattedRuleMembership,
    {
      group: { id: '00gFAKE2', type: 'OKTA_GROUP', profile: { name: 'Ops Handbook' } },
      membershipType: 'DIRECT',
      rules: [],
      attribution: 'exact',
    },
    {
      group: { id: '00gFAKE3', type: 'APP_GROUP', profile: { name: 'Salesforce Users' } },
      membershipType: 'RULE_BASED',
      rules: [],
      attribution: 'exact',
    },
    {
      group: { id: '00gFAKE4', type: 'OKTA_GROUP', profile: { name: 'Finance Readers' } },
      membershipType: 'UNKNOWN',
      rules: [],
      attribution: 'ambiguous',
    },
  ];

  it('names every non-zero bucket, so no membership goes unaccounted for', () => {
    render(<GroupMembershipsList {...base} user={user} memberships={memberships} />);

    expect(
      screen.getByText('1 by rule · 1 direct · 1 app-mastered · 1 unresolved'),
    ).toBeInTheDocument();
  });

  it('omits a bucket with no rows rather than printing a zero', () => {
    render(<GroupMembershipsList {...base} user={user} />);

    expect(screen.getByText('1 by rule')).toBeInTheDocument();
  });

  it('filters on the group name', async () => {
    render(<GroupMembershipsList {...base} user={user} memberships={memberships} />);

    await userEvent.type(screen.getByLabelText('Filter group memberships'), 'ops');

    expect(screen.getByRole('heading', { name: 'Ops Handbook' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Engineering' })).not.toBeInTheDocument();
  });

  it('filters on the rule that granted the membership, not just the group name', async () => {
    render(<GroupMembershipsList {...base} user={user} memberships={memberships} />);

    await userEvent.type(screen.getByLabelText('Filter group memberships'), 'auto-add');

    expect(screen.getByRole('heading', { name: 'Engineering' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ops Handbook' })).not.toBeInTheDocument();
  });

  it('narrows to one source bucket when a pill is pressed', async () => {
    render(<GroupMembershipsList {...base} user={user} memberships={memberships} />);

    await userEvent.click(screen.getByRole('button', { name: 'Direct' }));

    expect(screen.getByRole('heading', { name: 'Ops Handbook' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Engineering' })).not.toBeInTheDocument();
  });

  it('offers the way back when a filter matches nothing', async () => {
    render(<GroupMembershipsList {...base} user={user} memberships={memberships} />);

    await userEvent.type(screen.getByLabelText('Filter group memberships'), 'no-such-group');
    expect(screen.getByText('No memberships match')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(screen.getByRole('heading', { name: 'Engineering' })).toBeInTheDocument();
  });

  it('says the user is in no groups at all, which is not the same as a filter matching nothing', () => {
    render(<GroupMembershipsList {...base} user={user} memberships={[]} />);

    expect(screen.getByText('This user is not a member of any groups')).toBeInTheDocument();
    expect(screen.queryByText('No memberships match')).not.toBeInTheDocument();
    // Nothing to filter, so the header offers no filter.
    expect(screen.queryByLabelText('Filter group memberships')).not.toBeInTheDocument();
  });

  it('keeps a row open across a filter change', async () => {
    render(<GroupMembershipsList {...base} user={user} memberships={memberships} />);

    await openRow('Engineering');
    await userEvent.type(screen.getByLabelText('Filter group memberships'), 'engineering');

    expect(
      screen.getByRole('button', { name: 'Hide how Engineering was granted' }),
    ).toBeInTheDocument();
  });
});

/**
 * Every membership shape draws an explanation: these pin that a reader is never
 * shown nothing, and that the wording is the shared one rather than a second
 * opinion.
 */
describe('GroupMembershipsList — memberships with no rule to name', () => {
  const withSource = (over: Partial<GroupMembership>) =>
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={[{ ...formattedRuleMembership, ...over }]}
      />,
    );

  it('says the source was never determined rather than showing nothing', () => {
    withSource({ membershipType: 'UNKNOWN', rules: [], attribution: 'ambiguous' });

    expect(screen.getByText('Source not determined')).toBeInTheDocument();
  });

  it('never calls an unclassified membership a manual add', () => {
    withSource({ membershipType: 'UNKNOWN', rules: [], attribution: 'ambiguous' });

    expect(screen.queryByText(/added directly/i)).not.toBeInTheDocument();
  });

  it('names an app-mastered group as application-managed', () => {
    withSource({
      group: { id: '00gFAKE9', type: 'APP_GROUP', profile: { name: 'Salesforce Users' } },
      rules: [],
    });

    expect(screen.getByText('Managed by app')).toBeInTheDocument();
  });

  it('admits when a rule-managed membership has no rule attributed to it', () => {
    withSource({ rules: [] });

    expect(screen.getByText('Rule-managed, rule not identified')).toBeInTheDocument();
  });

  it('explains a direct membership in the shared wording', () => {
    withSource({ membershipType: 'DIRECT', rules: [] });

    expect(screen.getByText('Added directly')).toBeInTheDocument();
    // The proven case claims nothing about unevaluated conditions — the pair to
    // the assertion in the deduced case below, so neither can pass vacuously.
    expect(screen.queryByTitle(/not every rule condition could be evaluated/i)).toBeNull();
  });

  /**
   * Both DIRECT captions read "Added directly"; what distinguishes a deduced
   * manual add is the explanation the verdict badge carries on hover.
   */
  it('discloses that a direct membership the classifier only deduced was not fully evaluated', () => {
    withSource({ membershipType: 'DIRECT', rules: [], attribution: 'inferred' });

    expect(screen.getByText('Added directly')).toBeInTheDocument();
    expect(screen.getByTitle(/not every rule condition could be evaluated/i)).toBeInTheDocument();
  });

  /** The caveat is longer than the line, so it rides on the badge's `title`. */
  it('carries the full caveat on hover', () => {
    withSource({ membershipType: 'UNKNOWN', rules: [], attribution: 'ambiguous' });

    expect(screen.getByTitle(/the answer is missing/i)).toBeInTheDocument();
  });
});

/**
 * The per-row "Ask Okta" action: the one call that replaces a deduction with
 * Okta's own answer. The most important assertion is the negative — Okta *saying
 * nothing* must not read like Okta saying "no rule".
 */
describe('GroupMembershipsList — proving one membership against Okta', () => {
  const guessed: GroupMembership = {
    ...formattedRuleMembership,
    attribution: 'ambiguous',
  };
  const withProof = (
    onProveMembershipSource: (groupId: string) => Promise<MemberRuleAttribution>,
    memberships: GroupMembership[] = [guessed],
  ) =>
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={memberships}
        onProveMembershipSource={onProveMembershipSource}
        // These cases are about the **manual** button. The pane also asks
        // automatically about anything it could not settle; rendering off screen
        // keeps that backstop rung inert, so a click stays observable alone.
        isActive={false}
      />,
    );

  const askOkta = () => screen.getAllByRole('button', { name: /Ask Okta/ });

  it('offers no action at all unless a resolver is supplied — it is never free', async () => {
    render(<GroupMembershipsList {...base} user={user} />);
    await openRow('Engineering');

    expect(screen.queryByRole('button', { name: /Ask Okta/ })).not.toBeInTheDocument();
  });

  /**
   * The action is inside the disclosure. `inert` is what holds it out of the tab
   * order and the accessibility tree while the row is closed — jsdom does not
   * implement that, so the attribute itself is what this asserts.
   */
  it('is unreachable until the row is opened', async () => {
    withProof(vi.fn().mockResolvedValue({ state: 'no-rules' as const }));

    expect(askOkta()[0].closest('[inert]')).not.toBeNull();

    await openRow('Engineering');

    expect(askOkta()[0].closest('[inert]')).toBeNull();
  });

  it('asks about one group only when clicked, and only that group', async () => {
    const onProve = vi.fn().mockResolvedValue({ state: 'no-rules' as const });
    withProof(onProve, [
      guessed,
      {
        ...guessed,
        group: { ...guessed.group, id: '00gFAKE2', profile: { name: 'Ops Handbook' } },
      },
    ]);

    // Two rows, two offers, and nothing asked until one is pressed.
    expect(askOkta()).toHaveLength(2);
    expect(onProve).not.toHaveBeenCalled();

    await openRow('Engineering');
    await userEvent.click(within(rowFor('00gFAKE1')).getByRole('button', { name: /Ask Okta/ }));

    expect(onProve).toHaveBeenCalledTimes(1);
    expect(onProve).toHaveBeenCalledWith(guessed.group.id);
  });

  it('states Okta’s named rule as a fact once proven', async () => {
    withProof(() =>
      Promise.resolve({ state: 'rules', rules: [{ id: '0prFAKEhr', name: 'HR sync' }] }),
    );

    await openRow('Engineering');
    await userEvent.click(askOkta()[0]);

    expect(await screen.findByText(/Okta confirms: added by rule: HR sync/)).toBeInTheDocument();
  });

  it('states an Okta "no rule" answer as an authoritative manual add', async () => {
    withProof(() => Promise.resolve({ state: 'no-rules' }));

    await openRow('Engineering');
    await userEvent.click(askOkta()[0]);

    expect(await screen.findByText('Okta confirms: added directly')).toBeInTheDocument();
  });

  // The distinction the whole feature turns on.
  it('never turns "Okta said nothing" into "Okta says no rule"', async () => {
    withProof(() => Promise.resolve({ state: 'unknown' }));

    await openRow('Engineering');
    await userEvent.click(askOkta()[0]);

    expect(await screen.findByText(/Okta did not answer/)).toBeInTheDocument();
    expect(screen.queryByText(/Okta confirms/)).not.toBeInTheDocument();
  });

  it('treats a failed request the same way — no answer, not an answer', async () => {
    withProof(() => Promise.reject(new Error('rate limited')));

    await openRow('Engineering');
    await userEvent.click(askOkta()[0]);

    expect(await screen.findByText(/Okta did not answer/)).toBeInTheDocument();
    expect(screen.queryByText(/Okta confirms/)).not.toBeInTheDocument();
    // The row's own unproven classification is untouched by the failure.
    expect(screen.getAllByText('Rule:')).toHaveLength(1);
  });

  it('leaves the per-rule explanation standing beside Okta’s answer', async () => {
    withProof(() =>
      Promise.resolve({ state: 'rules', rules: [{ id: '0prFAKEhr', name: 'HR sync' }] }),
    );

    await openRow('Engineering');
    await userEvent.click(askOkta()[0]);
    await screen.findByText(/Okta confirms/);

    // The proof adds Okta's answer; it does not delete the evidence behind it.
    expect(clauseSentences()).toContain('department equals "Engineering"');
    expect(screen.getByText('Rule:')).toBeInTheDocument();
  });

  it('carries the full caveat about whose answer it is on hover', async () => {
    withProof(() => Promise.resolve({ state: 'no-rules' }));

    await openRow('Engineering');
    await userEvent.click(askOkta()[0]);

    expect(
      await screen.findByTitle(/Okta answering rather than the classifier/),
    ).toBeInTheDocument();
  });
});

/**
 * The backstop rung of the certainty ladder: the same endpoint, fired without a
 * click, for the memberships rungs 1-3 could not settle. The manual button stays
 * the only path for a settled row.
 */
describe('GroupMembershipsList — asking Okta about what it could not settle', () => {
  const unsettled: GroupMembership = { ...formattedRuleMembership, attribution: 'ambiguous' };
  const settled: GroupMembership = { ...formattedRuleMembership, attribution: 'exact' };

  /**
   * The pane asks through the batch resolver. This one answers each group from
   * the per-row mock, so a case can count what was asked about by group id.
   */
  const batchVia =
    (ask: (groupId: string) => Promise<MemberRuleAttribution>) => async (groupIds: string[]) => {
      const answers = new Map<string, MemberRuleAttribution>();
      for (const groupId of groupIds) answers.set(groupId, await ask(groupId));
      return answers;
    };

  const renderList = (
    onProveMembershipSource: (groupId: string) => Promise<MemberRuleAttribution>,
    memberships: GroupMembership[],
    extra: Record<string, unknown> = {},
  ) =>
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={memberships}
        onProveMembershipSource={onProveMembershipSource}
        onProveMembershipSources={batchVia(onProveMembershipSource)}
        {...extra}
      />,
    );

  it('asks about a membership it could not settle, with no click at all', async () => {
    const onProve = vi
      .fn()
      .mockResolvedValue({ state: 'rules', rules: [{ id: '0prX', name: 'HR sync' }] });
    renderList(onProve, [unsettled]);

    await waitFor(() => expect(onProve).toHaveBeenCalledWith(unsettled.group.id));
    // And the answer lands on the row, not merely in the network log.
    await openRow('Engineering');
    expect(await screen.findByText(/Okta confirms: added by rule: HR sync/)).toBeInTheDocument();
  });

  it('never spends a request on a membership it already proved', async () => {
    const onProve = vi.fn().mockResolvedValue({ state: 'no-rules' as const });
    renderList(onProve, [settled]);

    // Give the effect a turn to be wrong in.
    await openRow('Engineering');
    expect(onProve).not.toHaveBeenCalled();
  });

  it('asks once per row, however many times the list re-renders', async () => {
    const onProve = vi.fn().mockResolvedValue({ state: 'unknown' as const });
    const { rerender } = renderList(onProve, [unsettled]);

    await waitFor(() => expect(onProve).toHaveBeenCalledTimes(1));

    // `unknown` is terminal and must not be retried, or the backstop loops.
    rerender(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={[unsettled]}
        onProveMembershipSource={onProve}
        onProveMembershipSources={batchVia(onProve)}
      />,
    );
    await openRow('Engineering');
    expect(onProve).toHaveBeenCalledTimes(1);
  });

  it('issues nothing while the pane is off screen', async () => {
    const onProve = vi.fn().mockResolvedValue({ state: 'no-rules' as const });
    renderList(onProve, [unsettled], { isActive: false });

    await openRow('Engineering');
    expect(onProve).not.toHaveBeenCalled();
  });

  it('issues nothing until the membership list has finished loading', async () => {
    // A partial list is not a smaller answer: the classification is not final.
    const onProve = vi.fn().mockResolvedValue({ state: 'no-rules' as const });
    renderList(onProve, [unsettled], { isLoading: true });

    expect(onProve).not.toHaveBeenCalled();
  });

  const second: GroupMembership = {
    ...unsettled,
    group: { ...unsettled.group, id: '00gFAKE2', profile: { name: 'Ops Handbook' } },
  };
  const third: GroupMembership = {
    ...settled,
    group: { ...settled.group, id: '00gFAKE3', profile: { name: 'Everyone' } },
  };

  it('asks about every unsettled row as one batch, never row by row', async () => {
    const single = vi.fn().mockResolvedValue({ state: 'no-rules' as const });
    const batch = vi.fn().mockResolvedValue(new Map());
    renderList(single, [unsettled, second, third], { onProveMembershipSources: batch });

    await waitFor(() => expect(batch).toHaveBeenCalledTimes(1));
    expect(batch).toHaveBeenCalledWith(['00gFAKE1', '00gFAKE2']);
    expect(single).not.toHaveBeenCalled();
  });

  it('asks about nothing on its own when only the per-row resolver is supplied', async () => {
    const single = vi.fn().mockResolvedValue({ state: 'no-rules' as const });
    renderList(single, [unsettled, second], { onProveMembershipSources: undefined });

    await openRow('Engineering');
    expect(single).not.toHaveBeenCalled();
  });

  it('shows each row as asking until the batch settles', async () => {
    let settle: (answers: Map<string, MemberRuleAttribution>) => void = () => {};
    const batch = vi.fn(
      () => new Promise<Map<string, MemberRuleAttribution>>((resolve) => (settle = resolve)),
    );
    renderList(vi.fn(), [unsettled], { onProveMembershipSources: batch });

    await waitFor(() => expect(batch).toHaveBeenCalledTimes(1));
    const ask = () => within(rowFor('00gFAKE1')).getByRole('button', { name: /Ask Okta/ });
    await waitFor(() => expect(ask()).toBeDisabled());

    settle(new Map([['00gFAKE1', { state: 'no-rules' }]]));
    expect(
      await within(rowFor('00gFAKE1')).findByText('Okta confirms: added directly'),
    ).toBeInTheDocument();
  });

  it('returns a row the run never reached to not-asked, and never to an answer', async () => {
    // A cancelled run answers for the rows it reached and has no entry for the rest.
    const batch = vi
      .fn()
      .mockResolvedValue(
        new Map<string, MemberRuleAttribution>([
          ['00gFAKE1', { state: 'rules', rules: [{ id: '0prX', name: 'HR sync' }] }],
        ]),
      );
    renderList(vi.fn(), [unsettled, second], { onProveMembershipSources: batch });

    const reached = within(rowFor('00gFAKE1'));
    const skipped = within(rowFor('00gFAKE2'));
    expect(await reached.findByText(/Okta confirms: added by rule: HR sync/)).toBeInTheDocument();
    expect(skipped.getByRole('button', { name: /Ask Okta/ })).toBeEnabled();
    expect(skipped.queryByText(/Okta confirms/)).not.toBeInTheDocument();
    expect(skipped.queryByText(/Okta did not answer/)).not.toBeInTheDocument();
  });

  it('reads a failed row in the batch as no answer, never as added directly', async () => {
    const batch = vi
      .fn()
      .mockResolvedValue(
        new Map<string, MemberRuleAttribution>([['00gFAKE1', { state: 'unknown' }]]),
      );
    renderList(vi.fn(), [unsettled], { onProveMembershipSources: batch });

    const row = within(rowFor('00gFAKE1'));
    expect(await row.findByText(/Okta did not answer/)).toBeInTheDocument();
    expect(row.queryByText(/Okta confirms/)).not.toBeInTheDocument();
  });

  /** Stands in for another operation holding the activity bar. */
  const OtherOperation = () => {
    const { startProgress, completeProgress } = useProgress();
    return (
      <>
        <button onClick={() => startProgress('Export', 'Exporting', 3)}>start other</button>
        <button onClick={completeProgress}>finish other</button>
      </>
    );
  };

  it('waits for a running operation to finish before asking, and marks no row asked meanwhile', async () => {
    const batch = vi.fn().mockResolvedValue(new Map([['00gFAKE1', { state: 'no-rules' }]]));
    const tree = (memberships: GroupMembership[]) => (
      <ProgressProvider>
        <OtherOperation />
        <GroupMembershipsList
          {...base}
          user={user}
          memberships={memberships}
          onProveMembershipSource={vi.fn()}
          onProveMembershipSources={batch}
        />
      </ProgressProvider>
    );
    // Nothing unsettled yet, so the other operation starts first.
    const { rerender } = render(tree([settled]));
    await userEvent.click(screen.getByRole('button', { name: 'start other' }));

    rerender(tree([unsettled]));
    const row = within(rowFor('00gFAKE1'));
    expect(batch).not.toHaveBeenCalled();
    expect(row.getByRole('button', { name: /Ask Okta/ })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'finish other' }));

    await waitFor(() => expect(batch).toHaveBeenCalledTimes(1));
    expect(batch).toHaveBeenCalledWith(['00gFAKE1']);
    expect(await row.findByText('Okta confirms: added directly')).toBeInTheDocument();
  });

  it('leaves no row asking when the whole run rejects', async () => {
    const batch = vi.fn().mockRejectedValue(new Error('not connected'));
    renderList(vi.fn(), [unsettled], { onProveMembershipSources: batch });

    await waitFor(() => expect(batch).toHaveBeenCalledTimes(1));
    const row = within(rowFor('00gFAKE1'));
    await waitFor(() => expect(row.getByRole('button', { name: /Ask Okta/ })).toBeEnabled());
    expect(row.queryByText(/Okta confirms/)).not.toBeInTheDocument();
  });
});

/**
 * Selection. Resolution runs against `memberships` — the user's complete list —
 * never the filtered `visible` rows, so a pick made before a filter narrows the
 * list is still there once the filter widens back out.
 */
describe('GroupMembershipsList selection', () => {
  const secondMembership: GroupMembership = {
    group: { id: '00gFAKE2', type: 'OKTA_GROUP', profile: { name: 'Ops Handbook' } },
    membershipType: 'DIRECT',
    rules: [],
    attribution: 'exact',
  };

  it('ticks and unticks one group from its own row', async () => {
    const user2 = userEvent.setup();
    render(<GroupMembershipsList {...base} user={user} />);

    const box = screen.getByRole('checkbox', { name: 'Select Engineering' });
    await user2.click(box);
    expect(screen.getByRole('checkbox', { name: 'Select Engineering' })).toBeChecked();

    await user2.click(screen.getByRole('checkbox', { name: 'Select Engineering' }));
    expect(screen.getByRole('checkbox', { name: 'Select Engineering' })).not.toBeChecked();
  });

  it('keeps a pick that the filter has since hidden', async () => {
    const user2 = userEvent.setup();
    render(
      <GroupMembershipsList
        {...base}
        user={user}
        memberships={[formattedRuleMembership, secondMembership]}
      />,
    );

    await user2.click(screen.getByRole('checkbox', { name: 'Select Ops Handbook' }));
    expect(screen.getByRole('checkbox', { name: 'Select Ops Handbook' })).toBeChecked();

    // Filter down to the other group, hiding the ticked row entirely.
    await user2.type(screen.getByLabelText('Filter group memberships'), 'engineering');
    expect(screen.queryByRole('heading', { name: 'Ops Handbook' })).not.toBeInTheDocument();

    // Widen the filter back out: ids resolve against the full membership list,
    // so the pick survives even though its row was off screen.
    await user2.clear(screen.getByLabelText('Filter group memberships'));
    expect(screen.getByRole('checkbox', { name: 'Select Ops Handbook' })).toBeChecked();
  });
});

describe('GroupMembershipsList — an unread list is not an empty one', () => {
  /*
    `undefined` means nobody read this user's groups: the first load has not run,
    or it failed. `[]` means it was read and they are in none. The pane has to
    keep them apart, because everything downstream of the group context answers
    `isMemberOf*` two-valued over the list it is given.
  */
  it('says the groups could not be read rather than that there are none', () => {
    render(<GroupMembershipsList {...base} memberships={undefined} user={user} />);

    expect(screen.getByText('This user’s groups could not be read')).toBeInTheDocument();
    // The other claim — the one this pane is not entitled to make.
    expect(screen.queryByText('This user is not a member of any groups')).not.toBeInTheDocument();
  });

  it('still says "not a member of any groups" for a list that was read and is empty', () => {
    // Non-vacuity for the case above: the two absences render differently, so the
    // first assertion is about which one happened, not about emptiness.
    render(<GroupMembershipsList {...base} memberships={[]} user={user} />);

    expect(screen.getByText('This user is not a member of any groups')).toBeInTheDocument();
    expect(screen.queryByText('This user’s groups could not be read')).not.toBeInTheDocument();
  });
});
