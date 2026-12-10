import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { userIdentity, type UserIdentityOptions } from './userIdentity';
import type { OktaUser, UserStatus } from '../../../shared/types';

// Relative timestamps are computed against "now", so the clock is pinned.
const NOW = new Date('2026-08-15T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterAll(() => {
  vi.useRealTimers();
});

const makeUser = (overrides: Partial<OktaUser> = {}, status: UserStatus = 'ACTIVE') =>
  ({
    id: '00uFAKE9z8y7x6w5v',
    status,
    ...overrides,
    profile: {
      login: 'priya@example.com',
      email: 'priya@example.com',
      firstName: 'Priya',
      lastName: 'Raman',
      ...overrides.profile,
    },
  }) as OktaUser;

/** The summary's counts. */
const countsOf = (user: OktaUser, options?: UserIdentityOptions) =>
  userIdentity(user, options).summary.counts;

/** The lead's traits. */
const traitsOf = (user: OktaUser) => userIdentity(user).summary.lead.traits;

describe('userIdentity', () => {
  it('carries the user id as the crossfade key and the display name as the title', () => {
    const identity = userIdentity(makeUser());

    expect(identity.key).toBe('00uFAKE9z8y7x6w5v');
    expect(identity.name).toBe('Priya Raman');
  });

  it('falls back to the login when the profile has no name', () => {
    expect(userIdentity(makeUser({ profile: { firstName: '', lastName: '' } as never })).name).toBe(
      'priya@example.com',
    );
  });

  it.each([
    ['LOCKED_OUT', 'Locked out'],
    ['DEPROVISIONED', 'Deactivated'],
  ] as const)('leads %s with a danger mark — the statuses that must shout', (status, text) => {
    // In the Admin Console's words, not Okta's all-caps code.
    expect(userIdentity(makeUser({}, status)).summary.lead.mark).toEqual({
      tone: 'danger',
      text,
    });
  });

  it.each([
    ['ACTIVE', 'success', 'Active'],
    ['PROVISIONED', 'info', 'Pending activation'],
    ['STAGED', 'neutral', 'Staged'],
    ['SUSPENDED', 'warning', 'Suspended'],
    ['PASSWORD_EXPIRED', 'warning', 'Password expired'],
  ] as const)('leads %s with a %s "%s" mark', (status, tone, text) => {
    expect(userIdentity(makeUser({}, status)).summary.lead.mark).toEqual({ tone, text });
  });

  it('hands the user id to the address bar', () => {
    expect(userIdentity(makeUser()).id).toBe('00uFAKE9z8y7x6w5v');
    expect(userIdentity(makeUser({}, 'LOCKED_OUT')).id).toBe('00uFAKE9z8y7x6w5v');
  });

  it('omits the group count entirely while memberships are still loading', () => {
    // Not `0 groups` — that reads as a fact about the user rather than about the fetch.
    expect(countsOf(makeUser())).toEqual([]);
  });

  it.each([
    [0, '0', 'groups'],
    [1, '1', 'group'],
    [1284, '1,284', 'groups'],
  ])('renders a known count of %i as "%s %s"', (groupCount, value, label) => {
    expect(countsOf(makeUser(), { groupCount })[0]).toEqual({ value, label });
  });

  it('omits the app count entirely while the apps request is still outstanding', () => {
    // The header must not say "0 apps" about a question the panel has not asked yet.
    // Only `groupCount` was supplied, so the counts carry exactly that one fact.
    expect(countsOf(makeUser(), { groupCount: 3 })).toEqual([{ value: '3', label: 'groups' }]);
  });

  it.each([
    [0, '0', 'apps'],
    [1, '1', 'app'],
    [1284, '1,284', 'apps'],
  ])('renders a known app count of %i as "%s %s"', (appCount, value, label) => {
    // Zero is a real answer once the list has loaded — the omission above is about
    // not having asked, not about having no apps.
    expect(countsOf(makeUser(), { groupCount: 3, appCount })).toContainEqual({ value, label });
  });

  it('puts apps after groups in the counts', () => {
    expect(
      countsOf(makeUser(), { groupCount: 3, appCount: 7 }).map((count) => count.label),
    ).toEqual(['groups', 'apps']);
  });

  it('reports an app count even when the group count has not landed', () => {
    // The two facts are independent fetches; neither gates the other.
    expect(countsOf(makeUser(), { appCount: 7 })).toEqual([{ value: '7', label: 'apps' }]);
  });

  it('reports the rules that grant this user membership, when Okta named any', () => {
    const user = makeUser({
      managedBy: { rules: [{ id: '0prA', name: 'Engineers' }] },
    });

    expect(countsOf(user, { groupCount: 42 })).toContainEqual({
      value: '1',
      label: 'membership rule',
    });
  });

  it('says nothing about rules when the membership analysis has not run', () => {
    expect(countsOf(makeUser(), { groupCount: 42 })).toHaveLength(1);
  });

  it('states a null last login as "Never signed in" rather than dropping the fact', () => {
    // `null` is Okta answering the question; `undefined` is Okta not being asked.
    expect(traitsOf(makeUser({ lastLogin: null }))).toEqual(['Never signed in']);
  });

  it('states a known last login as recency', () => {
    expect(traitsOf(makeUser({ lastLogin: daysAgo(2) }))).toEqual(['Last sign-in 2 days ago']);
  });

  it('leaves the lead to the status when the payload carried no last login', () => {
    expect(traitsOf(makeUser())).toEqual([]);
  });

  it('states no created date: the Profile pane lists the lifecycle dates', () => {
    // `profileAttributes.lifecycleAttributes` carries Created (and Last Login) in the body.
    expect(JSON.stringify(userIdentity(makeUser({ created: daysAgo(400) })).summary)).not.toMatch(
      /Created|20\d\d/,
    );
  });

  it('links to the user in the Admin Console', () => {
    expect(userIdentity(makeUser()).link).toEqual({
      type: 'user',
      id: '00uFAKE9z8y7x6w5v',
    });
  });
});
