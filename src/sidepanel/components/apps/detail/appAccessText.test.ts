/**
 * Unit tests for the Access pane's prose: each finding's sentence, the
 * no-findings line's narrowing while people are uncounted, the summary
 * sentence, and the cost line.
 */
import { describe, it, expect } from 'vitest';
import type { FillTally } from './appAccess';
import {
  attributeValueText,
  countCostText,
  fillText,
  findingText,
  noFindingsText,
  summaryText,
} from './appAccessText';

const APP = 'Acme CRM';

const EMPTY_TALLY: FillTally = {
  ruleGroups: 0,
  rules: 0,
  direct: 0,
  directory: 0,
  app: 0,
  ownApp: 0,
  builtIn: 0,
  unknown: 0,
};

describe('findingText', () => {
  it('states an empty group as a warning', () => {
    expect(
      findingText({ code: 'empty-group', groupId: '00gFAKE1', groupName: 'Contractors' }, APP),
    ).toEqual({
      headline: 'Contractors has no members',
      detail: 'It is assigned to Acme CRM, but gives the app to nobody.',
      tone: 'warning',
    });
  });

  it('names a group missing from the snapshot as such, never by its raw id', () => {
    expect(
      findingText({ code: 'empty-group', groupId: '00gFAKE1', groupName: null }, APP).headline,
    ).toBe('A group not in the org snapshot has no members');
  });

  it('says an only rule is broken when Okta marked it invalid, inactive otherwise', () => {
    const base = { code: 'rules-not-active' as const, groupId: '00gFAKE1', groupName: 'Sales' };
    expect(
      findingText({ ...base, rules: [{ id: 'r1', name: 'R', status: 'INVALID' }] }, APP).headline,
    ).toBe("Sales's only rule is broken");
    expect(
      findingText({ ...base, rules: [{ id: 'r1', name: 'R', status: 'INACTIVE' }] }, APP).headline,
    ).toBe("Sales's only rule is inactive");
    expect(
      findingText(
        {
          ...base,
          rules: [
            { id: 'r1', name: 'R1', status: 'INACTIVE' },
            { id: 'r2', name: 'R2', status: 'INVALID' },
          ],
        },
        APP,
      ),
    ).toEqual({
      headline: "None of Sales's 2 rules is active",
      detail: 'No rule adds anyone to Sales now. People already in it keep Acme CRM.',
      tone: 'warning',
    });
  });

  it('names the app that fills a group, or says another app when unknown', () => {
    const base = { code: 'filled-by-app' as const, groupId: '00gFAKE1', groupName: 'HR feed' };
    expect(findingText({ ...base, appId: '0oaFAKE1', appLabel: 'Acme HR' }, APP)).toEqual({
      headline: 'HR feed is filled by Acme HR',
      detail: 'Who gets Acme CRM through HR feed follows what Acme HR imports.',
      tone: 'note',
    });
    expect(findingText({ ...base, appId: null, appLabel: null }, APP).headline).toBe(
      'HR feed is filled by another app',
    );
  });

  it('states individual assignments plainly, agreeing in number', () => {
    expect(
      findingText({ code: 'individual-alongside-groups', individualCount: 1, groupCount: 1 }, APP)
        .headline,
    ).toBe('1 person is assigned individually alongside 1 group');
    expect(
      findingText(
        { code: 'individual-alongside-groups', individualCount: 1204, groupCount: 6 },
        APP,
      ).headline,
    ).toBe(`${(1204).toLocaleString()} people are assigned individually alongside 6 groups`);
  });

  it('names the winning group and value of a contested attribute', () => {
    const text = findingText(
      {
        code: 'attribute-priority',
        attribute: 'role',
        setters: [
          { groupId: '00gA', groupName: 'Admins', value: 'admin', rank: 1 },
          { groupId: '00gB', groupName: 'Everyone else', value: 'viewer', rank: 3 },
        ],
        winnerGroupId: '00gA',
      },
      APP,
    );
    expect(text).toEqual({
      headline: 'role is set to different values by 2 groups',
      detail: 'For someone in more than one, Admins wins: role = admin, at priority 1.',
      tone: 'note',
    });
  });

  it('withholds the winner when a priority is missing, and says why', () => {
    const text = findingText(
      {
        code: 'attribute-priority',
        attribute: 'role',
        setters: [
          { groupId: '00gA', groupName: 'Admins', value: 'admin', rank: 1 },
          { groupId: '00gB', groupName: 'Other', value: 'viewer', rank: null },
        ],
        winnerGroupId: null,
      },
      APP,
    );
    expect(text.detail).toBe(
      'Okta did not report a priority for every one of these groups, so the winning value is not named.',
    );
  });

  it('says a tie at the top is why no winner is named', () => {
    const text = findingText(
      {
        code: 'attribute-priority',
        attribute: 'role',
        setters: [
          { groupId: '00gA', groupName: 'Admins', value: 'admin', rank: 1 },
          { groupId: '00gB', groupName: 'Other', value: 'viewer', rank: 1 },
        ],
        winnerGroupId: null,
      },
      APP,
    );
    expect(text.detail).toBe(
      'More than one of these groups holds the highest priority, so the winning value is not named.',
    );
  });
});

describe('noFindingsText', () => {
  it('claims the whole app is clean only once the individual check ran', () => {
    expect(noFindingsText(APP, 3, 'ran')).toBe('No problems found in how Acme CRM is assigned.');
  });

  it('narrows the claim to the groups while people are uncounted', () => {
    expect(noFindingsText(APP, 3, 'pending')).toBe(
      'No problems found in the 3 groups assigned to Acme CRM. Individual assignments are checked once people are counted.',
    );
  });
});

describe('summaryText', () => {
  it('lists every fill, joined with a serial and', () => {
    expect(
      summaryText(
        { ...EMPTY_TALLY, ruleGroups: 3, rules: 4, direct: 1, directory: 1, app: 1 },
        APP,
      ),
    ).toBe(
      'Of the groups assigned Acme CRM, 3 are filled by 4 rules, 1 has members added directly, 1 is mastered by Active Directory, and 1 is filled by another app.',
    );
  });

  it('states a single clause without a list', () => {
    expect(summaryText({ ...EMPTY_TALLY, direct: 2 }, APP)).toBe(
      'Of the groups assigned Acme CRM, 2 have members added directly.',
    );
  });

  it('agrees in number for one rule and one group', () => {
    expect(summaryText({ ...EMPTY_TALLY, ruleGroups: 1, rules: 1 }, APP)).toBe(
      'Of the groups assigned Acme CRM, 1 is filled by 1 rule.',
    );
  });

  it('names own-app, built-in and unknown groups', () => {
    expect(summaryText({ ...EMPTY_TALLY, ownApp: 1, builtIn: 1, unknown: 2, app: 2 }, APP)).toBe(
      "Of the groups assigned Acme CRM, 2 are filled by other apps, 1 is imported by Acme CRM itself, 1 is Okta's built-in Everyone group, and 2 are not in the org snapshot.",
    );
  });
});

describe('fillText', () => {
  it('returns null for rules, which the row lists itself', () => {
    expect(fillText({ kind: 'rules', rules: [] }, APP)).toBeNull();
  });

  it('never says "by hand" for a direct group', () => {
    const text = fillText({ kind: 'direct' }, APP);
    expect(text).toBe('No rule adds members to this group. Its members are added directly.');
    expect(text).not.toMatch(/by hand/);
  });

  it('names the directory, the feeding app, or says the snapshot lacks it', () => {
    expect(
      fillText({ kind: 'directory', appId: '0oaFAKEad', appLabel: 'corp.example.com' }, APP),
    ).toBe('Mastered by Active Directory (corp.example.com), not editable here.');
    expect(fillText({ kind: 'app', appId: '0oaFAKE1', appLabel: 'Acme HR' }, APP)).toBe(
      'Filled by Acme HR: its members are imported by that app (chained provisioning).',
    );
    expect(fillText({ kind: 'app', appId: null, appLabel: null }, APP)).toBe(
      'Filled by another app, which the org snapshot does not hold.',
    );
    expect(fillText({ kind: 'own-app' }, APP)).toBe('Imported by Acme CRM itself.');
    expect(fillText({ kind: 'built-in' }, APP)).toMatch(/built-in Everyone group/);
    expect(fillText({ kind: 'unknown' }, APP)).toMatch(/not in the org snapshot/);
  });
});

describe('attributeValueText', () => {
  it('keeps an empty string visible as a value', () => {
    expect(attributeValueText('')).toBe('""');
  });

  it('renders scalars, arrays and objects', () => {
    expect(attributeValueText('admin')).toBe('admin');
    expect(attributeValueText(3)).toBe('3');
    expect(attributeValueText(false)).toBe('false');
    expect(attributeValueText(['a', 'b'])).toBe('a, b');
    expect(attributeValueText({ seats: 2 })).toBe('{"seats":2}');
  });
});

describe('countCostText', () => {
  it('states the rate when the total is not known', () => {
    expect(countCostText(null)).toBe('Reads one page of assigned users per 200 people.');
  });

  it('states the exact page count for a known total', () => {
    expect(countCostText(150)).toBe('Reads 1 page of assigned users.');
    expect(countCostText(401)).toBe('Reads 3 pages of assigned users.');
  });
});
