/**
 * @module test/factories/ask
 * @description Fake entities and one settled answer of every variant, for the Ask
 * domain's suites.
 *
 * `everyAnswer` exists for the prefill invariant: a property that must hold for
 * every answer shape is only tested if every shape is in the list, so a new
 * variant added to `answers.ts` belongs here too.
 */
import type { AskAnswer } from '@/sidepanel/ask/answers';
import type { AttrPredicate, EntityRef } from '@/sidepanel/ask/slots';
import type { RankedAttribute } from '@/sidepanel/components/members/memberAnalytics';

export const joe: EntityRef = { kind: 'user', id: '00uFAKE0000000000001', name: 'Joe Park' };
export const jon: EntityRef = { kind: 'user', id: '00uFAKE0000000000002', name: 'Jon Ruiz' };
export const engineering: EntityRef = {
  kind: 'group',
  id: '00gFAKE0000000000001',
  name: 'Engineering',
};
export const salesNa: EntityRef = { kind: 'group', id: '00gFAKE0000000000002', name: 'Sales NA' };
export const salesforce: EntityRef = {
  kind: 'app',
  id: '0oaFAKE0000000000001',
  name: 'Salesforce',
};
export const deptEng: AttrPredicate = { attr: 'department', op: 'eq', value: 'Engineering' };

/** A ranked attribute keyed `key`, for Compose answers. */
export const ranked = (key: string, flagged: boolean): RankedAttribute => ({
  summary: {
    key,
    label: key,
    distinct: 2,
    populated: 10,
    total: 10,
    fillRate: 100,
    rows: [],
  },
  signals: flagged
    ? [{ kind: 'rule', weight: 1, label: 'A rule depends on it', description: 'x', ruleCount: 1 }]
    : [],
  score: flagged ? 1 : 0,
  flagged,
});

/** One answer of every verb and every branch. */
export const everyAnswer: AskAnswer[] = [
  {
    verb: 'compare',
    a: joe,
    b: jon,
    groups: { onlyA: [salesNa], onlyB: [], shared: 3 },
    completeness: 'complete',
    apps: { onlyA: [salesforce], onlyB: [], shared: 2 },
    focus: {
      app: salesforce,
      a: { reaches: true, grant: { scope: 'GROUP', via: salesNa } },
      b: { reaches: false },
    },
    established: [joe, jon, salesNa, salesforce],
  },
  {
    verb: 'compare',
    a: joe,
    b: jon,
    groups: { onlyA: [], onlyB: [engineering], shared: 3 },
    completeness: 'complete',
    apps: { onlyA: [], onlyB: [], shared: 2 },
    focus: null,
    established: [joe, jon, engineering],
  },
  {
    verb: 'compare',
    a: joe,
    b: jon,
    groups: { onlyA: [salesNa], onlyB: [], shared: 3 },
    completeness: { partial: 'walk-failed' },
    established: [joe, jon, salesNa],
  },
  {
    verb: 'access',
    user: joe,
    app: salesforce,
    completeness: 'complete',
    outcome: { kind: 'yes', grant: { scope: 'GROUP', via: salesNa }, alsoVia: [] },
    established: [joe, salesforce, salesNa],
  },
  {
    verb: 'access',
    user: joe,
    app: salesforce,
    completeness: 'complete',
    outcome: { kind: 'yes', grant: { scope: 'USER' }, alsoVia: [] },
    established: [joe, salesforce],
  },
  {
    verb: 'access',
    user: jon,
    app: salesforce,
    completeness: 'complete',
    outcome: {
      kind: 'no',
      paths: [
        {
          group: salesNa,
          feed: 'rules',
          rules: [
            {
              rule: { id: '0prFAKE0000000000001', name: 'Sales NA' },
              verdict: { kind: 'fails', clauses: ['user.region == "NA"'] },
            },
          ],
        },
      ],
      rulesChecked: 4,
    },
    established: [jon, salesforce, salesNa],
  },
  {
    verb: 'access',
    user: jon,
    app: salesforce,
    completeness: { partial: 'walk-stopped' },
    outcome: { kind: 'withheld', reason: 'assignment-unread' },
    established: [jon, salesforce],
  },
  {
    verb: 'compose',
    group: engineering,
    completeness: 'complete',
    memberCount: 10,
    signals: [ranked('department', true)],
    quiet: [ranked('title', false)],
    ruleCoupling: 'checked',
    established: [engineering],
  },
  {
    verb: 'compose',
    group: engineering,
    completeness: { partial: 'walk-failed' },
    established: [engineering],
  },
  {
    verb: 'find',
    predicate: deptEng,
    users: [joe],
    completeness: 'complete',
    total: 1,
    variants: 0,
    established: [joe],
  },
  {
    verb: 'find',
    predicate: deptEng,
    users: [joe],
    completeness: { partial: 'walk-stopped' },
    read: 1,
    established: [joe],
  },
  {
    verb: 'build',
    predicate: deptEng,
    group: engineering,
    completeness: 'complete',
    outcome: {
      kind: 'preview',
      expression: 'user.department=="Engineering"',
      matchCount: 12,
      joinCount: 2,
      overlaps: [],
    },
    established: [engineering],
  },
  {
    verb: 'build',
    predicate: deptEng,
    group: engineering,
    completeness: 'complete',
    outcome: { kind: 'withheld', reason: 'undraftable-value' },
    established: [engineering],
  },
  {
    verb: 'build',
    predicate: deptEng,
    group: engineering,
    completeness: { partial: 'walk-failed' },
    outcome: { kind: 'withheld', reason: 'search-incomplete' },
    established: [engineering],
  },
];
