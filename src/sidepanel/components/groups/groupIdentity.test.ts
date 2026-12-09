import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { groupIdentity } from './groupIdentity';
import type { GroupSummary, GroupType } from '../../../shared/types';

// Relative timestamps are computed against "now", so the clock is pinned. `4 days ago`
// otherwise stops being true the moment the fixture ages.
const NOW = new Date('2026-08-15T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterAll(() => {
  vi.useRealTimers();
});

const makeGroup = (overrides: Partial<GroupSummary> = {}): GroupSummary => ({
  id: '00gFAKE1a2b3c4d5e6',
  name: 'Engineering',
  type: 'OKTA_GROUP',
  memberCount: 1284,
  hasRules: false,
  ruleCount: 0,
  ...overrides,
});

/** The summary's counts. */
const countsOf = (group: GroupSummary) => groupIdentity(group).summary.counts;

describe('groupIdentity', () => {
  it('carries the group id as the crossfade key and the name as the title', () => {
    const identity = groupIdentity(makeGroup());

    expect(identity.key).toBe('00gFAKE1a2b3c4d5e6');
    expect(identity.name).toBe('Engineering');
  });

  it.each([
    ['OKTA_GROUP', 'Okta group', 'primary'],
    ['APP_GROUP', 'App group', 'warning'],
    ['BUILT_IN', 'Built-in group', 'neutral'],
  ] as const)('leads a %s with the "%s" mark', (type, text, tone) => {
    // The header draws no badge, so the type is the lead's dot-marked word.
    expect(groupIdentity(makeGroup({ type })).summary.lead.mark).toEqual({ tone, text });
  });

  it('falls back to the built-in mark for a group type Okta added after this map', () => {
    // The union is widened by the zod boundary before this map learns the new member, so
    // the lookup has to survive a miss rather than dropping the mark from the header.
    const identity = groupIdentity(makeGroup({ type: 'DIRECTORY_GROUP' as GroupType }));

    expect(identity.summary.lead.mark).toEqual({ tone: 'neutral', text: 'Built-in group' });
  });

  it('leads with the type alone, and hands the group id to the address bar', () => {
    const identity = groupIdentity(makeGroup());

    expect(identity.summary.lead).toEqual({
      mark: { tone: 'primary', text: 'Okta group' },
      traits: [],
    });
    expect(identity.id).toBe('00gFAKE1a2b3c4d5e6');
  });

  it('groups the member count with thousands separators', () => {
    expect(countsOf(makeGroup({ memberCount: 1284 }))[0]).toEqual({
      value: '1,284',
      label: 'members',
    });
  });

  it.each([
    [0, 'members'],
    [1, 'member'],
    [2, 'members'],
  ])('labels %i as "%s"', (memberCount, label) => {
    expect(countsOf(makeGroup({ memberCount }))[0]).toMatchObject({ label });
  });

  it('omits the member count when it was never read', () => {
    expect(countsOf(makeGroup({ memberCount: null }))).toEqual([]);
  });

  it('reports the rules that assign members here, once there are any', () => {
    expect(countsOf(makeGroup({ hasRules: true, ruleCount: 2 }))).toContainEqual({
      value: '2',
      label: 'assigning rules',
    });
  });

  it('reports the rules that merely reference the group separately', () => {
    expect(countsOf(makeGroup({ usedInRuleCount: 3 }))).toContainEqual({
      value: '3',
      label: 'rule references',
    });
  });

  it('says nothing about rules while the rules payload is still unknown', () => {
    // `usedInRuleCount` is undefined until the rules load, and `ruleCount` reads 0 in that
    // same window — "0 rules" would state as fact something the panel has not asked.
    const counts = countsOf(makeGroup({ ruleCount: 0, usedInRuleCount: undefined }));

    expect(counts).toEqual([{ value: '1,284', label: 'members' }]);
  });

  it('drops a rule count of zero rather than stating an absence nobody asked about', () => {
    // Unlike `memberCount`, where `0 members` answers a real question, "0 references" is
    // noise beside the counts that matter — and indistinguishable from "not loaded".
    expect(countsOf(makeGroup({ usedInRuleCount: 0 })).map((count) => count.label)).toEqual([
      'members',
    ]);
  });

  it('states no timestamps: they are the About section’s', () => {
    // Created, Profile and Membership moved to `GroupMetadataSection`, whose story asserts
    // the two update clocks keep their recency there.
    const identity = groupIdentity(
      makeGroup({
        created: daysAgo(1600),
        lastUpdated: daysAgo(4),
        lastMembershipUpdated: daysAgo(900),
      }),
    );

    expect(JSON.stringify(identity.summary)).not.toMatch(/ago|20\d\d/);
    expect(identity.summary.notice).toBeUndefined();
  });

  it('links to the group in the Admin Console', () => {
    expect(groupIdentity(makeGroup()).link).toEqual({
      type: 'group',
      id: '00gFAKE1a2b3c4d5e6',
    });
  });
});
