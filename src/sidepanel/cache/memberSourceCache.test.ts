/**
 * The member-source breakdown is derived from a group's member list and must never
 * outlive it: Group Detail renders the manual-vs-rule meter directly above the
 * membership controls, and a breakdown surviving a membership write would assert a
 * pre-mutation split for the rest of its TTL.
 *
 * These run against the real `registerDerived('memberSource', 'groupMembers')`
 * wiring rather than a test-local registration — the generic cascade is covered in
 * `entityCache.test.ts`; what matters here is that this module's own registration
 * is in force.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readMemberSource, writeMemberSource } from './memberSourceCache';
import { invalidate, resetEntityCache } from './entityCache';
import { cacheKeys } from './keys';
import type { MemberSourceBreakdown } from '../../shared/membership/groupSource';

/** A minimal, invariant-respecting breakdown (`direct + ruleBased === total`). */
const breakdown: MemberSourceBreakdown = {
  total: 10,
  direct: 4,
  ruleBased: 6,
  unattributed: 0,
  byRule: [],
};

describe('memberSourceCache derivation', () => {
  beforeEach(() => {
    resetEntityCache();
  });

  it('serves a written breakdown back', () => {
    writeMemberSource('00gFAKE1', breakdown);

    expect(readMemberSource('00gFAKE1')).toEqual(breakdown);
  });

  /** A caller dropping the member list need not know a breakdown exists. */
  it('drops the breakdown when its source member list is invalidated', () => {
    writeMemberSource('00gFAKE1', breakdown);

    invalidate(cacheKeys.groupMembers('00gFAKE1'));

    expect(readMemberSource('00gFAKE1')).toBeNull();
  });

  /** The cascade rewrites only the leading segment, so it stays scoped to one group. */
  it('leaves another group’s breakdown alone', () => {
    writeMemberSource('00gFAKE1', breakdown);
    writeMemberSource('00gFAKE2', breakdown);

    invalidate(cacheKeys.groupMembers('00gFAKE1'));

    expect(readMemberSource('00gFAKE1')).toBeNull();
    expect(readMemberSource('00gFAKE2')).toEqual(breakdown);
  });

  /**
   * The cascade fires on the requested key, not only on what was cached: a
   * breakdown can outlive its member list, and invalidating pre-emptively after a
   * write is the normal path.
   */
  it('drops the breakdown even when the member list itself was never cached', () => {
    writeMemberSource('00gFAKE1', breakdown);

    invalidate(cacheKeys.groupMembers('00gFAKE1'));

    expect(readMemberSource('00gFAKE1')).toBeNull();
  });
});
