/**
 * @module sidepanel/components/rules/ruleIdentity.test
 * @description The rule header's identity descriptor: what it states, and what it
 * omits.
 *
 * The omissions are the point — a fact the builder cannot answer is omitted,
 * never shown as a misleading zero — and every one of these fields has a zero
 * that means something different from "unknown".
 */
import { describe, it, expect } from 'vitest';
import { ruleIdentity } from './ruleIdentity';
import type { FormattedRule } from '../../../shared/types';

/** A minimal rule; each test overrides only the fields it is about. */
const rule = (over: Partial<FormattedRule> = {}): FormattedRule => ({
  id: '0prFAKErule000000001',
  name: 'Engineering intake',
  status: 'ACTIVE',
  condition: "user.department == 'Engineering'",
  conditionExpression: "user.department == 'Engineering'",
  groupIds: [],
  groupNames: [],
  userAttributes: [],
  created: '2024-01-01T00:00:00.000Z',
  lastUpdated: '2024-06-01T00:00:00.000Z',
  ...over,
});

/** The rule's header summary. */
const summaryOf = (r: FormattedRule) => ruleIdentity(r).summary;

describe('ruleIdentity', () => {
  it('names the rule and keys on its id', () => {
    const identity = ruleIdentity(rule());

    expect(identity.name).toBe('Engineering intake');
    expect(identity.key).toBe('0prFAKErule000000001');
  });

  it('offers no Okta deep link, because Okta has no per-rule route', () => {
    // `OktaAdminTarget` has no 'rule', and the nearest real target is the org's
    // rules *list*: an "open in Okta" that lands on a search page is a worse
    // answer than no link.
    expect(ruleIdentity(rule()).link).toBeUndefined();
  });

  it('always hands the rule id to the address bar', () => {
    expect(ruleIdentity(rule()).id).toBe('0prFAKErule000000001');
  });
});

describe('ruleIdentity status', () => {
  it('leads an active rule with an Active mark, and no notice', () => {
    const summary = summaryOf(rule({ status: 'ACTIVE' }));

    expect(summary.lead).toEqual({ mark: { tone: 'success', text: 'Active' }, traits: [] });
    expect(summary.notice).toBeUndefined();
  });

  it('leads an inactive rule with one Inactive mark', () => {
    // The counts describe what the rule *would* do; this says whether it is
    // doing it.
    const summary = summaryOf(rule({ status: 'INACTIVE' }));

    expect(summary.lead.mark).toEqual({ tone: 'warning', text: 'Inactive' });
    expect(summary.notice).toBeUndefined();
  });

  it('marks an INVALID rule Broken, never Inactive, and states the status', () => {
    // `isPaused = status !== 'ACTIVE'` gave a rule Okta can no longer evaluate
    // the inactive word, asserting a decision no admin made.
    const summary = summaryOf(rule({ status: 'INVALID' }));

    expect(summary.lead.mark).toEqual({ tone: 'danger', text: 'Broken' });
    expect(summary.notice).toEqual({
      tone: 'danger',
      text: 'Okta marks this rule invalid and can no longer evaluate it. It can only be deleted.',
    });
  });
});

describe('ruleIdentity counts', () => {
  it('counts target groups, attributes and conflicts, pluralising each', () => {
    const { counts } = summaryOf(
      rule({
        groupIds: ['00gFAKE0000000000001'],
        userAttributes: ['user.department', 'user.title'],
        conflicts: [
          { severity: 'high', reason: 'overlaps', rule2: { name: 'Other' } },
          { severity: 'low', reason: 'overlaps', rule2: { name: 'Another' } },
        ] as FormattedRule['conflicts'],
      }),
    );

    expect(counts).toEqual([
      { value: '1', label: 'target group' },
      { value: '2', label: 'attributes read' },
      { value: '2', label: 'conflicts' },
    ]);
  });

  /*
    Each of these zeros means something, and none of them means "unknown" — which is
    exactly why attributes and conflicts are not rendered. A rule with no target groups is
    stated as such; "0 conflicts" is the state most rules are in permanently.
  */
  it('states zero target groups, and omits the other counts at zero', () => {
    expect(summaryOf(rule({ groupIds: [], userAttributes: [], conflicts: [] })).counts).toEqual([
      { value: '0', label: 'target groups' },
    ]);
  });

  it('omits the conflict count when conflicts were never populated', () => {
    expect(summaryOf(rule({ conflicts: undefined })).counts).toEqual([
      { value: '0', label: 'target groups' },
    ]);
  });
});

describe('ruleIdentity timestamps', () => {
  /*
    Created and Updated moved to the detail view's In Okta section
    (`RuleDetailView.test.tsx` asserts them there, and that an unparseable date is
    left out rather than printed).
  */
  it('states no timestamps in the header summary', () => {
    expect(JSON.stringify(summaryOf(rule()))).not.toMatch(/Updated|Created|ago|20\d\d/);
  });
});
