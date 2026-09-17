/**
 * Tests for `useBlastRadius`'s retraction invariant.
 *
 * The engine itself is pure and tested under `shared/membership/blastRadius`;
 * what this hook adds is *when a report exists*, and — the subject of these
 * cases — what it says in the windows where one does not.
 *
 * The group context is the sharp edge. `isMemberOf*` is answered two-valued over
 * the list it is given, so `[]` is the claim **this user is in no groups**, not a
 * weaker version of "we have not looked". The hook therefore returns `undefined`
 * in every state where no report about the current subject exists, and retracts
 * it in lockstep with `drafted` — the two are halves of one answer, and a clause
 * ledger rendered from one without the other would assert a membership verdict
 * from a list nobody read (D-E).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { OktaUser } from '../../shared/types';
import type { RuleInventoryState } from '../../shared/membership/blastRadiusTypes';

vi.mock('./fetchGroupRulesRequest', () => ({
  loadCachedGroupNames: vi.fn(async () => new Map<string, string>()),
}));

import { useBlastRadius } from './useBlastRadius';

const ada = {
  id: '00uFAKE0001',
  status: 'ACTIVE',
  profile: { login: 'ada@example.com', email: 'ada@example.com', department: 'Sales' },
} as OktaUser;

const grace = { ...ada, id: '00uFAKE0002' } as OktaUser;

/** One membership, enough for the context to be a non-empty list when committed. */
const memberships = [
  {
    group: { id: '00gFAKE0001', profile: { name: 'Sales EMEA' } },
    attribution: 'exact',
    rules: [],
  },
] as never;

const rules: RuleInventoryState = { status: 'available', rules: [] };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useBlastRadius group context (D-E)', () => {
  it('withholds the context before anything has been analysed', () => {
    const { result } = renderHook(() =>
      useBlastRadius({ user: ada, memberships, rules, oktaOrigin: 'https://x.okta.com' }),
    );

    expect(result.current.groupContext).toBeUndefined();
    expect(result.current.drafted).toBeNull();
    expect(result.current.report.status).toBe('not-computed');
  });

  it('commits the real list alongside the report', async () => {
    const { result } = renderHook(() =>
      useBlastRadius({ user: ada, memberships, rules, oktaOrigin: 'https://x.okta.com' }),
    );

    act(() => result.current.analyze({ department: 'Marketing' }));

    await waitFor(() => expect(result.current.groupContext).toBeDefined());
    expect(result.current.groupContext).toHaveLength(1);
    expect(result.current.drafted).not.toBeNull();
  });

  it('withholds it again after reset, rather than dropping to an empty list', async () => {
    const { result } = renderHook(() =>
      useBlastRadius({ user: ada, memberships, rules, oktaOrigin: 'https://x.okta.com' }),
    );

    act(() => result.current.analyze({ department: 'Marketing' }));
    await waitFor(() => expect(result.current.groupContext).toBeDefined());

    act(() => result.current.reset());

    expect(result.current.groupContext).toBeUndefined();
    expect(result.current.drafted).toBeNull();
  });

  /*
    The window the defect was filed against: the report retracts on a subject
    change, and the context has to retract with it. Returning `[]` here told any
    consumer that asked that the NEW user is in no groups.
  */
  it('withholds it when the subject user changes, in the same render as the report', async () => {
    const { result, rerender } = renderHook(
      ({ user }: { user: OktaUser }) =>
        useBlastRadius({ user, memberships, rules, oktaOrigin: 'https://x.okta.com' }),
      { initialProps: { user: ada } },
    );

    act(() => result.current.analyze({ department: 'Marketing' }));
    await waitFor(() => expect(result.current.groupContext).toBeDefined());

    rerender({ user: grace });

    expect(result.current.report.status).toBe('not-computed');
    expect(result.current.groupContext).toBeUndefined();
    expect(result.current.drafted).toBeNull();
  });

  it('withholds it when there is no user at all', () => {
    const { result } = renderHook(() =>
      useBlastRadius({ user: null, memberships, rules, oktaOrigin: 'https://x.okta.com' }),
    );

    expect(result.current.groupContext).toBeUndefined();
  });

  /*
    The one case where an empty list is the right answer: Okta was read and the
    user really is in nothing. That must still be `[]`, or the distinction this
    whole file is about collapses the other way.
  */
  it('still commits [] for a user Okta says is in no groups', async () => {
    const { result } = renderHook(() =>
      useBlastRadius({ user: ada, memberships: [], rules, oktaOrigin: 'https://x.okta.com' }),
    );

    act(() => result.current.analyze({ department: 'Marketing' }));

    await waitFor(() => expect(result.current.groupContext).toEqual([]));
    expect(result.current.groupContext).not.toBeUndefined();
  });
});
