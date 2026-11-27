/**
 * Tests for `userCohortBasket` — the ad-hoc basket a filter-scoped verb runs
 * against.
 *
 * Two claims carry the feature and both are pinned here: what it produces is a
 * basket a verb cannot distinguish from the reader's own, and producing it
 * touches the real store not at all. The second is asserted from the store's
 * side rather than by spying on a call, because "nothing was written" is a fact
 * about the basket afterwards, not about which functions ran.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { groupMembersBasket, rosterTicks, userCohortBasket } from './cohortBasket';
import { countsByKind, selectionStore } from './selectionStore';
import type { OktaUser } from '../../shared/types';

function member(n: number): OktaUser {
  return {
    id: `00uFAKE0000000000${n}`,
    status: 'ACTIVE',
    profile: {
      firstName: 'Ada',
      lastName: `Lovelace ${n}`,
      email: `member${n}@example.com`,
      login: `member${n}@example.com`,
    },
  };
}

const members = [member(1), member(2), member(3)];

beforeEach(() => {
  selectionStore.clearAll();
});

describe('userCohortBasket', () => {
  it('holds one user entry per member, in the order given', () => {
    const basket = userCohortBasket(members);

    expect(basket.picked.map((ref) => ref.id)).toEqual([
      '00uFAKE00000000001',
      '00uFAKE00000000002',
      '00uFAKE00000000003',
    ]);
    expect(basket.picked.every((ref) => ref.kind === 'user')).toBe(true);
  });

  it('names each entry the way the reader saw it', () => {
    const basket = userCohortBasket([member(1)]);

    expect(basket.picked[0].name).toBe('Ada Lovelace 1');
  });

  it('stamps one derivation time across the whole batch', () => {
    // Nobody ticked these rows, so there is no per-row moment to record — and a
    // per-row stamp would invent an ordering the reader never expressed.
    const basket = userCohortBasket(members);
    const stamps = new Set(basket.picked.map((ref) => ref.pickedAt));

    expect(stamps.size).toBe(1);
    expect(basket.picked[0].pickedAt).toBeGreaterThan(0);
  });

  it('counts as one non-empty user partition', () => {
    expect(countsByKind(userCohortBasket(members))).toEqual({ user: 3 });
  });

  it('reports an empty cohort as an absent partition, not a zero one', () => {
    const basket = userCohortBasket([]);

    expect(basket.picked).toEqual([]);
    expect(countsByKind(basket)).toEqual({});
  });

  it('writes nothing to the reader’s basket', () => {
    userCohortBasket(members);

    expect(selectionStore.getSnapshot().picked).toEqual([]);
  });

  it('leaves a basket the reader had already assembled exactly as it was', () => {
    selectionStore.toggle({ kind: 'group', id: '00gFAKE0000000001', name: 'Marketing' });
    const before = selectionStore.getSnapshot();

    userCohortBasket(members);

    // Identity, not equality: a rebuilt-but-equal basket would still have
    // re-rendered every surface subscribed to it.
    expect(selectionStore.getSnapshot()).toBe(before);
  });
});

describe('rosterTicks', () => {
  it('acts on the rows ticked in this roster, and only counts the ones ticked elsewhere', () => {
    selectionStore.toggle({ kind: 'user', id: members[1].id, name: 'here' });
    selectionStore.toggle({ kind: 'user', id: '00uFAKEELSEWHERE001', name: 'elsewhere' });
    selectionStore.toggle({ kind: 'group', id: '00gFAKEGROUP0000001', name: 'a group' });

    const ticks = rosterTicks(selectionStore.getSnapshot(), members);

    expect(ticks.here.map((user) => user.id)).toEqual([members[1].id]);
    // A ticked group is not a ticked person elsewhere.
    expect(ticks.elsewhere).toBe(1);
  });

  it('reports nothing elsewhere when every tick is in the roster', () => {
    selectionStore.toggle({ kind: 'user', id: members[0].id, name: 'here' });
    expect(rosterTicks(selectionStore.getSnapshot(), members)).toEqual({
      here: [members[0]],
      elsewhere: 0,
    });
  });
});

describe('groupMembersBasket', () => {
  const group = { id: '00gFAKEGROUP0000001', name: 'Engineering - All' };

  it('holds the group and exactly the users given — rows ticked elsewhere are not in it', () => {
    selectionStore.toggle({ kind: 'user', id: '00uFAKEELSEWHERE001', name: 'elsewhere' });
    const { here } = rosterTicks(
      {
        picked: [
          ...selectionStore.getSnapshot().picked,
          { kind: 'user', id: members[2].id, name: 'x', pickedAt: 1 },
        ],
      },
      members,
    );

    const basket = groupMembersBasket(group, here);

    expect(basket.picked.map((ref) => `${ref.kind}:${ref.id}`)).toEqual([
      `group:${group.id}`,
      `user:${members[2].id}`,
    ]);
    expect(countsByKind(basket)).toEqual({ group: 1, user: 1 });
  });

  it('leaves an empty user partition absent, never zero', () => {
    expect(countsByKind(groupMembersBasket(group, []))).toEqual({ group: 1 });
  });

  it('does not touch the reader’s selection', () => {
    const before = selectionStore.getSnapshot();
    groupMembersBasket(group, members);
    expect(selectionStore.getSnapshot()).toBe(before);
  });
});
