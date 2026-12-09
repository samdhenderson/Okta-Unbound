/**
 * Tests for Home's task registry: every row's words with and without a subject,
 * the order, what a press does, which rows a build omits, and the vocabulary
 * rules the list promises (verb-led, "View" never "See", no row that implies
 * anyone is removed).
 */
import { describe, expect, it } from 'vitest';
import {
  isAvailable,
  TASK_KINDS,
  tasksFor,
  type Picked,
  type SubjectRef,
  type TaskAction,
  type TaskCapabilities,
  type TaskFacts,
  type TaskKind,
  type TaskRowView,
} from './taskRegistry';

const NO_FACTS: TaskFacts = { memberCount: null, groupType: null };

const ALL: TaskCapabilities = {
  canNavigateTo: () => true,
  canDraftRule: () => true,
  canOpenUsersReport: () => true,
};

const ADA: SubjectRef = { kind: 'user', id: '00uFAKE0000000000001', name: 'Ada Lovelace' };
const ENG: SubjectRef = { kind: 'group', id: '00gFAKE0000000000001', name: 'Engineering' };

const labels = (rows: TaskRowView[]) => rows.map((row) => row.label);
const lines = (rows: TaskRowView[]) => rows.map((row) => [row.label, row.detail]);

/** Run a chooser row's press for one picked entity. */
function choose(action: TaskAction, picked: Partial<Picked> = {}) {
  if (action.kind !== 'choose' || !action.to) throw new Error('Expected a one-pick chooser');
  return action.to({ kind: action.chooser, id: 'PICKED', name: 'Picked', ...picked });
}

/** Run a two-pick row's press: the second chooser's heading, and where both picks land. */
function chooseTwo(action: TaskAction, first: Picked, second: Picked) {
  if (action.kind !== 'choose' || !action.then) throw new Error('Expected a two-pick chooser');
  return { title: action.then.title(first), intent: action.then.to(first, second) };
}

/** Every row of every kind, in every subject state, for the vocabulary sweeps. */
function everyRow(): TaskRowView[] {
  const facts: TaskFacts[] = [
    NO_FACTS,
    { ...NO_FACTS, memberCount: 1284, groupType: 'OKTA_GROUP' },
    { ...NO_FACTS, memberCount: 12, groupType: 'OKTA_GROUP' },
  ];
  return TASK_KINDS.flatMap((kind) =>
    [null, ADA, ENG].flatMap((subject) =>
      facts.flatMap((f) => {
        const view = tasksFor(kind, subject, f, ALL);
        return [...view.cross, ...view.rows];
      }),
    ),
  );
}

describe('tasksFor with no subject', () => {
  it('lists each kind in the designed order, with its second lines', () => {
    const expected: Record<TaskKind, string[][]> = {
      users: [
        ['View group membership sources', 'Rule, direct add or app.'],
        ['Check group membership', 'Why in a group, or not. You pick both.'],
        ['View apps and their sources', 'And the group behind each.'],
        ['Compare two users', 'Groups and apps side by side. You pick both.'],
        ['Preview a profile change', 'Groups gained or lost. The analysis runs at Save.'],
        ['View fields your rules read', 'Fields your rules depend on.'],
        ['Check a user against a rule', 'Clause by clause. You pick both.'],
        ['View a user’s activity', 'Changes, sign-ins and apps opened, and who made each change.'],
        [
          'Find who was refused or locked out today',
          'Across the org, and what they share. 1 read; more on a busy day.',
        ],
      ],
      groups: [
        ['View group members and sources', 'And what put each one there.'],
        ['Find dormant members', 'Not signed in within 6 months.'],
        ['View rules around a group', 'Rules that fill it or read it.'],
        ['Gain insight into group access', 'Apps it assigns, admin roles, push.'],
        ['Build a group rule', 'Preview who it adds first.'],
        ['Check a user’s membership', 'Why in it, or not. You pick both.'],
        ['Gain insight into MFA coverage', 'No-MFA members. The scan waits for its confirm.'],
        ['Gain insight into group makeup', 'How members split by profile value.'],
        ['View group changes', 'Who joined or left, and the person, rule or automation behind it.'],
      ],
      apps: [
        ['View who gets an app', 'Assigning groups, in order, and problems.'],
        ['View app changes', 'Who or what changed it, in the last 90 days.'],
        [
          'Find assignments a group could hold',
          'Assignments one group covers. Runs the Profiles scan.',
        ],
      ],
      rules: [
        ['Build a group rule', 'Blocks or text; preview who it adds.'],
        ['Check a rule against a user', 'Clause by clause. You pick both.'],
        ['View a rule in plain words', 'Condition, target groups, conflicts.'],
        [
          'Change a rule’s target groups',
          'Opens Edit groups, on a rule that is not Broken. Writes after confirm.',
        ],
        [
          'View members a rule alone holds',
          'No other active rule assigns them. Runs Preview impact, on a rule with target groups.',
        ],
      ],
      policies: [
        ['View policy expressions', 'A sign-on policy’s rules as sentences.'],
        [
          'Draft a sign-in expression',
          'Draft a change, on a readable expression in a policy that states its kind. Nothing is written to Okta.',
        ],
      ],
    };
    for (const kind of TASK_KINDS) {
      const view = tasksFor(kind, null, NO_FACTS, ALL);
      expect(view.cross).toEqual([]);
      expect(lines(view.rows)).toEqual(expected[kind]);
    }
  });

  it('opens a chooser of the right kind, then the page the row names', () => {
    const users = tasksFor('users', null, NO_FACTS, ALL).rows;
    expect(choose(users[0].action)).toEqual({ type: 'user', id: 'PICKED' });
    expect(choose(users[2].action)).toEqual({ type: 'user', id: 'PICKED', pane: 'apps' });
    expect(choose(users[7].action)).toEqual({ type: 'user', id: 'PICKED', pane: 'activity' });
    const groupRows = tasksFor('groups', null, NO_FACTS, ALL).rows;
    expect(choose(groupRows[8].action)).toEqual({ type: 'group', id: 'PICKED', pane: 'activity' });
    expect(users[3].action).toMatchObject({ chooser: 'user', opens: 'user' });
    expect(
      chooseTwo(
        users[3].action,
        { kind: 'user', id: '00uFAKE1', name: 'Ada Lovelace' },
        { kind: 'user', id: '00uFAKE2', name: 'Grace Hopper' },
      ),
    ).toEqual({
      title: 'Compare Ada Lovelace with another user',
      intent: { type: 'user', id: '00uFAKE1', compareWith: '00uFAKE2' },
    });
    expect(choose(users[4].action)).toEqual({ type: 'user', id: 'PICKED', pane: 'profile' });

    const grace: Picked = { kind: 'user', id: '00uFAKE2', name: 'Grace Hopper' };
    const eng: Picked = { kind: 'group', id: ENG.id, name: ENG.name };
    const rule: Picked = { kind: 'rule', id: '0prFAKE1', name: 'Engineers' };
    expect(users[1].action).toMatchObject({ chooser: 'user', then: { chooser: 'group' } });
    expect(chooseTwo(users[1].action, grace, eng)).toEqual({
      title: 'Check Grace Hopper’s membership in a group',
      intent: { type: 'user', id: grace.id, check: { kind: 'group', id: eng.id, name: eng.name } },
    });
    expect(users[6].action).toMatchObject({ chooser: 'user', then: { chooser: 'rule' } });
    expect(chooseTwo(users[6].action, grace, rule)).toEqual({
      title: 'Check Grace Hopper against a rule',
      intent: { type: 'user', id: grace.id, check: { kind: 'rule', id: rule.id } },
    });

    const groups = tasksFor('groups', null, NO_FACTS, ALL).rows;
    expect(choose(groups[0].action)).toEqual({ type: 'group', id: 'PICKED' });
    expect(groups[5].action).toMatchObject({ chooser: 'group', then: { chooser: 'user' } });
    expect(chooseTwo(groups[5].action, eng, grace)).toEqual({
      title: 'Check a user’s membership in Engineering',
      intent: { type: 'user', id: grace.id, check: { kind: 'group', id: eng.id, name: eng.name } },
    });
    expect(choose(groups[1].action)).toEqual({
      type: 'group',
      id: 'PICKED',
      pane: 'members',
      memberFilter: {
        dimension: 'lastLogin',
        value: 'notWithin:6m',
        label: 'Not signed in within 6 months',
      },
    });
    expect(choose(groups[2].action)).toEqual({ type: 'group', id: 'PICKED', pane: 'rules' });
    expect(choose(groups[3].action)).toEqual({ type: 'group', id: 'PICKED', pane: 'access' });
    expect(choose(groups[4].action)).toEqual({ type: 'rule', draft: { groupId: 'PICKED' } });
    expect(choose(groups[6].action)).toEqual({
      type: 'group',
      id: 'PICKED',
      pane: 'insights',
      section: 'mfa-coverage',
    });
    expect(groups[6].action).toMatchObject({
      note: 'Opening a group loads a roster of up to 1,000 members, 1 request per 200 members; a larger one waits for Load members. The scan runs only after its confirm, 1 request per member.',
    });
    expect(choose(groups[7].action)).toEqual({ type: 'group', id: 'PICKED', pane: 'insights' });

    const apps = tasksFor('apps', null, NO_FACTS, ALL).rows;
    for (const row of apps) expect(row.action).toMatchObject({ kind: 'choose', chooser: 'app' });
    expect(choose(apps[0].action)).toEqual({ type: 'app', id: 'PICKED' });
    expect(choose(apps[1].action)).toEqual({ type: 'app', id: 'PICKED', pane: 'activity' });
    expect(choose(apps[2].action)).toEqual({
      type: 'app',
      id: 'PICKED',
      pane: 'profiles',
      scan: true,
    });
    expect(apps[2].action).toMatchObject({
      note: 'The scan reads the app’s assignments at 40 pages a minute, then the members of each assigned group. Nothing is written to Okta.',
    });
    const rules = tasksFor('rules', null, NO_FACTS, ALL).rows;
    expect(rules[0].action).toMatchObject({ kind: 'choose', chooser: 'group' });
    expect(chooseTwo(rules[1].action, rule, grace)).toEqual({
      title: 'Check Engineers against a user',
      intent: { type: 'rule', id: rule.id, open: { verb: 'check-user', userId: grace.id } },
    });
    expect(choose(rules[2].action)).toEqual({ type: 'rule', id: 'PICKED' });
    expect(choose(rules[3].action)).toEqual({
      type: 'rule',
      id: 'PICKED',
      open: { verb: 'edit-targets' },
    });
    expect(choose(rules[4].action)).toEqual({
      type: 'rule',
      id: 'PICKED',
      open: { verb: 'preview-impact' },
    });
    expect(rules[4].action).toMatchObject({
      note: 'Preview impact reads each target group’s roster, 1 request per 200 members, and the org’s rules.',
    });
    for (const row of tasksFor('policies', null, NO_FACTS, ALL).rows) {
      expect(choose(row.action)).toEqual({ type: 'policy', id: 'PICKED' });
    }
  });

  it('lists only rows that navigate, directly or through a chooser', () => {
    const kinds = TASK_KINDS.flatMap((kind) => tasksFor(kind, null, NO_FACTS, ALL).rows).map(
      (row) => row.action.kind,
    );
    expect(kinds.every((kind) => kind === 'navigate' || kind === 'choose')).toBe(true);
  });

  it('states what a roster row walks before a group is chosen, from the page size', () => {
    const groups = tasksFor('groups', null, NO_FACTS, ALL).rows;
    expect(groups[0].action).toMatchObject({
      note: 'Members loads a roster of up to 1,000 members on open, 1 request per 200 members; a larger one waits for Load members.',
    });
    expect(groups[1].action).toMatchObject({
      note: 'Reads the whole roster, 1 request per 200 members.',
    });
  });
});

describe('tasksFor with a user in use', () => {
  it('names the user in every Users row', () => {
    const view = tasksFor('users', ADA, NO_FACTS, ALL);
    expect(view.cross).toEqual([]);
    expect(lines(view.rows)).toEqual([
      ['View Ada Lovelace’s membership sources', 'Rule, direct add or app.'],
      ['Check Ada Lovelace’s group membership', 'You pick the group.'],
      ['View Ada Lovelace’s apps', 'And the group behind each.'],
      ['Compare Ada Lovelace with another user', 'You pick the user.'],
      ['Preview a profile change for Ada Lovelace', 'The analysis runs at Save.'],
      ['View fields your rules read', 'On Ada Lovelace’s profile.'],
      ['Check Ada Lovelace against a rule', 'You pick the rule.'],
      [
        'View Ada Lovelace’s activity',
        'Changes, sign-ins and apps opened, and who made each change.',
      ],
    ]);
  });

  it('opens the user’s own page, pane or check, or Compare with a chosen user', () => {
    const rows = tasksFor('users', ADA, NO_FACTS, ALL).rows;
    expect(rows.map((row) => row.action)).toEqual([
      { kind: 'navigate', intent: { type: 'user', id: ADA.id } },
      expect.objectContaining({ kind: 'choose', chooser: 'group', opens: 'user' }),
      { kind: 'navigate', intent: { type: 'user', id: ADA.id, pane: 'apps' } },
      expect.objectContaining({ kind: 'choose', chooser: 'user', opens: 'user' }),
      { kind: 'navigate', intent: { type: 'user', id: ADA.id, pane: 'profile' } },
      { kind: 'navigate', intent: { type: 'user', id: ADA.id, pane: 'profile' } },
      expect.objectContaining({ kind: 'choose', chooser: 'rule', opens: 'user' }),
      { kind: 'navigate', intent: { type: 'user', id: ADA.id, pane: 'activity' } },
    ]);
    expect(choose(rows[1].action, { kind: 'group', id: ENG.id, name: ENG.name })).toEqual({
      type: 'user',
      id: ADA.id,
      check: { kind: 'group', id: ENG.id, name: ENG.name },
    });
    expect(choose(rows[3].action, { kind: 'user', id: '00uFAKE2' })).toEqual({
      type: 'user',
      id: ADA.id,
      compareWith: '00uFAKE2',
    });
    expect(choose(rows[6].action, { kind: 'rule', id: '0prFAKE1' })).toEqual({
      type: 'user',
      id: ADA.id,
      check: { kind: 'rule', id: '0prFAKE1' },
    });
  });

  it('lifts only the rows that involve a user onto the other kinds', () => {
    const groups = tasksFor('groups', ADA, NO_FACTS, ALL);
    expect(lines(groups.cross)).toEqual([
      ['Check Ada Lovelace’s membership in a group', 'You pick the group.'],
    ]);
    expect(choose(groups.cross[0].action, { kind: 'group', id: ENG.id, name: ENG.name })).toEqual({
      type: 'user',
      id: ADA.id,
      check: { kind: 'group', id: ENG.id, name: ENG.name },
    });
    expect(labels(groups.rows)).toEqual([
      'View group members and sources',
      'Find dormant members',
      'View rules around a group',
      'Gain insight into group access',
      'Build a group rule',
      'Gain insight into MFA coverage',
      'Gain insight into group makeup',
      'View group changes',
    ]);

    const apps = tasksFor('apps', ADA, NO_FACTS, ALL);
    expect(apps.cross).toEqual([]);
    expect(labels(apps.rows)).toEqual([
      'View who gets an app',
      'View app changes',
      'Find assignments a group could hold',
    ]);

    const rules = tasksFor('rules', ADA, NO_FACTS, ALL);
    expect(lines(rules.cross)).toEqual([
      ['Check a rule against Ada Lovelace', 'You pick the rule.'],
    ]);
    expect(labels(rules.rows)).toEqual([
      'Build a group rule',
      'View a rule in plain words',
      'Change a rule’s target groups',
      'View members a rule alone holds',
    ]);

    const policies = tasksFor('policies', ADA, NO_FACTS, ALL);
    expect(policies.cross).toEqual([]);
    expect(labels(policies.rows)).toEqual([
      'View policy expressions',
      'Draft a sign-in expression',
    ]);
  });
});

describe('tasksFor with a group in use', () => {
  const COUNTED: TaskFacts = { ...NO_FACTS, memberCount: 1284, groupType: 'OKTA_GROUP' };

  it('names the group in every Groups row, and states what each roster row reads', () => {
    expect(lines(tasksFor('groups', ENG, COUNTED, ALL).rows)).toEqual([
      ['View Engineering’s members and sources', '1,284 members: waits for Load members.'],
      [
        'Find dormant members of Engineering',
        'Reading its roster of 1,284 members takes 7 requests.',
      ],
      ['View rules around Engineering', 'Rules that fill it or read it.'],
      ['Gain insight into Engineering’s access', 'Apps it assigns, admin roles, push.'],
      ['Build a rule for Engineering', 'Preview who it adds first.'],
      ['Check a user’s membership in Engineering', 'You pick the user.'],
      [
        'Gain insight into Engineering’s MFA coverage',
        '1,284 members: waits for Load members, then the scan.',
      ],
      ['Gain insight into Engineering’s makeup', 'How members split by profile value.'],
      [
        'View Engineering’s changes',
        'Who joined or left, and the person, rule or automation behind it.',
      ],
    ]);
  });

  it('says a roster that fits the page’s budget loads on open, at its exact cost', () => {
    const rows = tasksFor('groups', ENG, { ...COUNTED, memberCount: 12 }, ALL).rows;
    expect(rows[0].detail).toBe('Reading its roster of 12 members takes 1 request.');
    expect(rows[1].detail).toBe('Reading its roster of 12 members takes 1 request.');
    expect(rows[6].detail).toBe('The scan’s confirm comes first: 12 requests, one per member.');
    const empty = tasksFor('groups', ENG, { ...COUNTED, memberCount: 0 }, ALL).rows;
    expect(empty[0].detail).toBe('Reading its empty roster takes 1 request.');
    expect(empty[6].detail).toBe('Its roster is empty: there is no one to scan.');
    const one = tasksFor('groups', ENG, { ...COUNTED, memberCount: 1 }, ALL).rows;
    expect(one[0].detail).toBe('Reading its roster of 1 member takes 1 request.');
  });

  it('withholds a count it does not have, and says how the page decides instead', () => {
    const rows = tasksFor('groups', ENG, NO_FACTS, ALL).rows;
    expect(rows[0].detail).toBe(
      'Members loads a roster of up to 1,000 members on open, 1 request per 200 members; a larger one waits for Load members.',
    );
    expect(rows[1].detail).toBe(
      'Not signed in within 6 months. Reads the whole roster, 1 request per 200 members.',
    );
    expect(rows.some((row) => /\b0 members\b/.test(row.detail))).toBe(false);
  });

  it('opens the group’s own panes, and the builder seeded with it', () => {
    const rows = tasksFor('groups', ENG, COUNTED, ALL).rows;
    expect(rows.map((row) => row.action)).toEqual([
      { kind: 'navigate', intent: { type: 'group', id: ENG.id } },
      {
        kind: 'navigate',
        intent: expect.objectContaining({ type: 'group', id: ENG.id, pane: 'members' }),
      },
      { kind: 'navigate', intent: { type: 'group', id: ENG.id, pane: 'rules' } },
      { kind: 'navigate', intent: { type: 'group', id: ENG.id, pane: 'access' } },
      { kind: 'navigate', intent: { type: 'rule', draft: { groupId: ENG.id } } },
      expect.objectContaining({ kind: 'choose', chooser: 'user', opens: 'user' }),
      {
        kind: 'navigate',
        intent: { type: 'group', id: ENG.id, pane: 'insights', section: 'mfa-coverage' },
      },
      { kind: 'navigate', intent: { type: 'group', id: ENG.id, pane: 'insights' } },
      { kind: 'navigate', intent: { type: 'group', id: ENG.id, pane: 'activity' } },
    ]);
  });

  it('checks a chosen user against the group, carrying its type when it has been read', () => {
    const known = tasksFor('groups', ENG, COUNTED, ALL).rows[5];
    expect(choose(known.action, { kind: 'user', id: '00uFAKE2' })).toEqual({
      type: 'user',
      id: '00uFAKE2',
      check: { kind: 'group', id: ENG.id, name: ENG.name, groupType: 'OKTA_GROUP' },
    });
    // Unread type: the check still opens; the user page reads the type first.
    const unknown = tasksFor('groups', ENG, NO_FACTS, ALL).rows[5];
    expect(unknown.detail).toBe('You pick the user.');
    expect(choose(unknown.action, { kind: 'user', id: '00uFAKE2' })).toEqual({
      type: 'user',
      id: '00uFAKE2',
      check: { kind: 'group', id: ENG.id, name: ENG.name },
    });
  });

  it('lifts only the rows that involve a group onto the other kinds', () => {
    const users = tasksFor('users', ENG, COUNTED, ALL);
    expect(lines(users.cross)).toEqual([
      ['Check a user’s membership in Engineering', 'You pick the user.'],
    ]);
    expect(labels(users.rows)).not.toContain('Check group membership');
    expect(users.rows).toHaveLength(8);

    const rules = tasksFor('rules', ENG, COUNTED, ALL);
    expect(lines(rules.cross)).toEqual([
      ['Build a rule for Engineering', 'Preview who it adds first.'],
    ]);
    expect(labels(rules.rows)[0]).toBe('Check a rule against a user');

    expect(tasksFor('apps', ENG, COUNTED, ALL).cross).toEqual([]);
    expect(tasksFor('policies', ENG, COUNTED, ALL).cross).toEqual([]);
  });
});

describe('which rows carry the subject’s name', () => {
  it('marks every row of the subject’s own kind and every "With" row, and no generic row', () => {
    for (const kind of TASK_KINDS) {
      expect(tasksFor(kind, null, NO_FACTS, ALL).rows.every((row) => !row.named)).toBe(true);
      for (const subject of [ADA, ENG]) {
        const view = tasksFor(kind, subject, NO_FACTS, ALL);
        expect(view.cross.every((row) => row.named)).toBe(true);
        const own = (subject.kind === 'user' ? 'users' : 'groups') === kind;
        expect(view.rows.every((row) => row.named === own)).toBe(true);
      }
    }
  });
});

describe('availability', () => {
  it('omits a row whose destination this build cannot open', () => {
    const noApps: TaskCapabilities = { ...ALL, canNavigateTo: (type) => type !== 'app' };
    expect(tasksFor('apps', null, NO_FACTS, noApps).rows).toEqual([]);
    expect(tasksFor('users', null, NO_FACTS, noApps).rows).toHaveLength(9);
  });

  it('omits the sign-in trouble row when the Users tab cannot open a report', () => {
    const noReport: TaskCapabilities = { ...ALL, canOpenUsersReport: () => false };
    expect(tasksFor('users', null, NO_FACTS, noReport).rows.map((row) => row.id)).not.toContain(
      'sign-in-trouble',
    );
    expect(tasksFor('users', null, NO_FACTS, ALL).rows.map((row) => row.id)).toContain(
      'sign-in-trouble',
    );
  });

  it('omits the builder rows when the builder cannot be seeded', () => {
    const noDraft: TaskCapabilities = { ...ALL, canDraftRule: () => false };
    expect(labels(tasksFor('rules', null, NO_FACTS, noDraft).rows)).not.toContain(
      'Build a group rule',
    );
    expect(labels(tasksFor('rules', ENG, NO_FACTS, noDraft).cross)).toEqual([]);
  });

  it('needs both ends of a chooser row: the kind searched and the page opened', () => {
    const action: TaskAction = {
      kind: 'choose',
      chooser: 'rule',
      opens: 'user',
      to: () => ({ type: 'user', id: 'x' }),
    };
    expect(isAvailable(action, ALL)).toBe(true);
    expect(isAvailable(action, { ...ALL, canNavigateTo: (t) => t !== 'rule' })).toBe(false);
    expect(isAvailable(action, { ...ALL, canNavigateTo: (t) => t !== 'user' })).toBe(false);
  });

  it('offers a two-pick row only where both of its choosers can search', () => {
    const action: TaskAction = {
      kind: 'choose',
      chooser: 'user',
      opens: 'user',
      then: { chooser: 'rule', title: () => 'Second', to: () => ({ type: 'user', id: 'x' }) },
    };
    expect(isAvailable(action, ALL)).toBe(true);
    expect(isAvailable(action, { ...ALL, canNavigateTo: (t) => t !== 'rule' })).toBe(false);
  });

  it('with nothing reachable, lists nothing rather than rows that only refuse', () => {
    const none: TaskCapabilities = {
      canNavigateTo: () => false,
      canDraftRule: () => false,
      canOpenUsersReport: () => false,
    };
    for (const kind of TASK_KINDS) {
      expect(tasksFor(kind, null, NO_FACTS, none).rows).toEqual([]);
    }
  });
});

describe('the list’s vocabulary', () => {
  const rows = everyRow();

  it('leads every label with a verb from the lexicon', () => {
    const verbs = /^(View|Check|Compare|Preview|Find|Build|Draft|Change|Gain insight into) /;
    for (const row of rows) expect(row.label).toMatch(verbs);
  });

  it('says View, never See', () => {
    for (const row of rows) expect(`${row.label} ${row.detail}`).not.toMatch(/\bsee\b/i);
  });

  // Okta does not document what turning a rule off does to existing members, so
  // no row says they are removed, and none says they stay.
  it('never says anyone is removed or kept when a rule is turned off', () => {
    for (const row of rows) {
      expect(`${row.label} ${row.detail}`).not.toMatch(/\b(remov\w*|kick\w*|evict\w*|drop\w*)\b/i);
    }
    const sole = rows.find((row) => row.id === 'sole-members');
    expect(sole?.detail).toMatch(/^No other active rule assigns them\./);
    expect(`${sole?.label} ${sole?.detail}`).not.toMatch(/\b(leave|lose|lost|stays?|kept)\b/i);
  });

  it('ends every second line in a full stop', () => {
    for (const row of rows) expect(row.detail).toMatch(/\.$/);
  });

  it('gives every row in a list a unique id', () => {
    for (const kind of TASK_KINDS) {
      for (const subject of [null, ADA, ENG]) {
        const view = tasksFor(kind, subject, NO_FACTS, ALL);
        const ids = [...view.cross, ...view.rows].map((row) => row.id);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });
});
