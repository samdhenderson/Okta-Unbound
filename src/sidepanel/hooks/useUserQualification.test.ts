/**
 * `useUserQualification` — the user rung's zero-request checks. The group
 * picker's search is mocked at the `useOktaApi` facade and never exercised
 * here; what these pin is the composition: pending before inputs load, the
 * inventory states, retraction on user change, and a verdict that follows the
 * live memberships.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { resetEntityCache } from '../cache/entityCache';
import type { FormattedRule, GroupMembership, OktaUser } from '../../shared/types';
import type { RuleInventoryState } from './useUserMemberships';
import type { GroupSearchResult } from './useAddToGroup';

const makeApiRequest = vi.fn();
vi.mock('./useOktaApi', () => ({
  useOktaApi: () => ({ searchGroups: vi.fn(), makeApiRequest }),
}));

import { useUserQualification } from './useUserQualification';

const TARGET = '00gFAKETARGET1';

const user = (id = '00uFAKEONE'): OktaUser => ({
  id,
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'L',
    department: 'Engineering',
  },
});

const membership = (groupId: string): GroupMembership => ({
  group: { id: groupId, type: 'OKTA_GROUP', profile: { name: `Group ${groupId}` } },
  membershipType: 'DIRECT',
  rules: [],
  attribution: 'exact',
});

const rule = (over: Partial<FormattedRule> = {}): FormattedRule => ({
  id: '0prFAKE0001',
  name: 'Engineers',
  status: 'ACTIVE',
  condition: 'user.department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: [TARGET],
  userAttributes: ['department'],
  created: '',
  lastUpdated: '',
  ...over,
});

const available: RuleInventoryState = { status: 'available', rules: [rule()] };
const group: GroupSearchResult = {
  id: TARGET,
  name: 'Target',
  description: '',
  type: 'OKTA_GROUP',
};

const setup = (over: Partial<Parameters<typeof useUserQualification>[0]> = {}) =>
  renderHook(
    (props: Partial<Parameters<typeof useUserQualification>[0]>) =>
      useUserQualification({
        user: user(),
        memberships: [],
        rules: available,
        targetTabId: 1,
        oktaOrigin: 'https://example.okta.com',
        enabled: true,
        ...over,
        ...props,
      }),
    { initialProps: {} },
  );

describe('useUserQualification — verbs', () => {
  it('omits Check rule until the inventory is available, and Check group without a tab', () => {
    const unresolved = setup({ rules: { status: 'unresolved' }, targetTabId: null });
    expect(unresolved.result.current.openRulePicker).toBeUndefined();
    expect(unresolved.result.current.openGroupPicker).toBeUndefined();
    const ready = setup();
    expect(ready.result.current.openRulePicker).toBeDefined();
    expect(ready.result.current.openGroupPicker).toBeDefined();
  });

  it('offers neither on the search rung', () => {
    const { result } = setup({ user: null });
    expect(result.current.openRulePicker).toBeUndefined();
    expect(result.current.openGroupPicker).toBeUndefined();
  });
});

describe('useUserQualification — check', () => {
  it('starts at none', () => {
    expect(setup().result.current.check).toEqual({ kind: 'none' });
  });

  it('is pending, never a verdict, while memberships are undefined', () => {
    const { result } = setup({ memberships: undefined });
    act(() => result.current.pickRule(rule()));
    expect(result.current.check).toEqual({ kind: 'pending', reason: 'memberships' });
  });

  it('assesses a picked rule against the rung user and the complete membership list', () => {
    const { result } = setup();
    act(() => result.current.pickRule(rule()));
    expect(result.current.check).toMatchObject({
      kind: 'rule',
      verdict: { headline: 'grants', coverage: 'none' },
    });
  });

  it('a group check is pending on an unresolved inventory and inventory-unavailable on a failed one', () => {
    const unresolved = setup({ rules: { status: 'unresolved' } });
    act(() => unresolved.result.current.groupPicker.pick(group));
    expect(unresolved.result.current.check).toEqual({ kind: 'pending', reason: 'inventory' });

    const failed = setup({ rules: { status: 'unavailable' } });
    act(() => failed.result.current.groupPicker.pick(group));
    expect(failed.result.current.check).toMatchObject({
      kind: 'group',
      verdict: { kind: 'inventory-unavailable' },
    });
  });

  it('feeds a group check only the rules that target it', () => {
    const elsewhere = rule({ id: '0prFAKEELSE', groupIds: ['00gFAKEOTHER'] });
    const { result } = setup({ rules: { status: 'available', rules: [elsewhere] } });
    act(() => result.current.groupPicker.pick(group));
    expect(result.current.check).toMatchObject({
      kind: 'group',
      verdict: { kind: 'no-feeding-rule' },
    });
  });

  it('an APP_GROUP is app-managed whatever the rules say', () => {
    const { result } = setup();
    act(() => result.current.groupPicker.pick({ ...group, type: 'APP_GROUP' }));
    expect(result.current.check).toMatchObject({ kind: 'group', verdict: { kind: 'app-managed' } });
  });

  it('follows the live memberships: an add flips would-be-added to already-member', () => {
    const { result, rerender } = setup();
    act(() => result.current.groupPicker.pick(group));
    expect(result.current.check).toMatchObject({ verdict: { kind: 'would-be-added' } });
    rerender({ memberships: [membership(TARGET)] });
    expect(result.current.check).toMatchObject({ verdict: { kind: 'already-member' } });
  });

  it('retracts the check when the user changes, and on clear', () => {
    const { result, rerender } = setup();
    act(() => result.current.pickRule(rule()));
    expect(result.current.check.kind).toBe('rule');
    rerender({ user: user('00uFAKETWO') });
    expect(result.current.check).toEqual({ kind: 'none' });

    rerender({});
    act(() => result.current.pickRule(rule()));
    act(() => result.current.clear());
    expect(result.current.check).toEqual({ kind: 'none' });
  });
});

describe('useUserQualification — a group forwarded without its type', () => {
  const UNTYPED = { id: '00gFAKE0000000000009', name: 'Picked by name' };
  const groupRecord = (type?: string) => ({
    success: true,
    status: 200,
    data: {
      id: UNTYPED.id,
      ...(type ? { type } : {}),
      profile: { name: 'Target as Okta names it' },
      _embedded: { stats: { usersCount: 3 } },
    },
  });

  beforeEach(() => {
    resetEntityCache();
    makeApiRequest.mockReset();
  });

  it('reads the group once for its type, pending until it answers, then assesses it', async () => {
    let answer: (value: unknown) => void = () => {};
    makeApiRequest.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = setup({ rules: { status: 'available', rules: [] } });
    act(() => result.current.checkGroup(UNTYPED));
    expect(result.current.check).toEqual({
      kind: 'pending',
      reason: 'group',
      groupName: 'Picked by name',
    });
    await act(async () => answer(groupRecord('APP_GROUP')));
    await waitFor(() =>
      expect(result.current.check).toMatchObject({
        kind: 'group',
        group: { id: UNTYPED.id, name: 'Target as Okta names it', type: 'APP_GROUP' },
        verdict: { kind: 'app-managed' },
      }),
    );
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('says the group is gone when Okta answers 404, and runs no check', async () => {
    makeApiRequest.mockResolvedValue({ success: false, status: 404 });
    const { result } = setup();
    act(() => result.current.checkGroup(UNTYPED));
    await waitFor(() =>
      expect(result.current.check).toEqual({
        kind: 'unavailable',
        reason: 'group-missing',
        groupName: 'Picked by name',
      }),
    );
  });

  it('says the type was not reported rather than assuming one', async () => {
    makeApiRequest.mockResolvedValue(groupRecord());
    const { result } = setup();
    act(() => result.current.checkGroup(UNTYPED));
    await waitFor(() =>
      expect(result.current.check).toMatchObject({
        kind: 'unavailable',
        reason: 'group-type-unreported',
      }),
    );
  });

  it('says the read failed when Okta could not be asked', async () => {
    makeApiRequest.mockResolvedValue({ success: false, status: 500 });
    const { result } = setup();
    act(() => result.current.checkGroup(UNTYPED));
    await waitFor(() =>
      expect(result.current.check).toMatchObject({ kind: 'unavailable', reason: 'group-unread' }),
    );
  });

  it('spends no read on a group forwarded with its type', () => {
    const { result } = setup();
    act(() => result.current.checkGroup(group));
    expect(result.current.check).toMatchObject({ kind: 'group' });
    expect(makeApiRequest).not.toHaveBeenCalled();
  });
});
