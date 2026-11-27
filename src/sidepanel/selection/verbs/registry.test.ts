/**
 * @module sidepanel/selection/verbs/registry.test
 * @description Unit tests for the basket-verb registry.
 *
 * Two jobs. The first is the assembly itself — verbs auto-register via
 * `import.meta.glob`, so this pins that every one of them is keyed by its own
 * `id` and honours the descriptor's invariants, whichever files exist.
 *
 * The second is the gating arithmetic, which is what makes a combination verb
 * fall out for free: `needs` is the whole story, an unavailable verb is
 * **omitted** rather than disabled, and `missingKinds` names *which* partition
 * is empty so a pane can state the reason for the absence rather than the bare
 * absence (`docs/claims.md`).
 */
import { describe, it, expect, vi } from 'vitest';
import {
  availableVerbs,
  buildVerbRegistry,
  isVerbAvailable,
  missingKinds,
  verbsForPath,
} from './registry';
import type { BasketVerb } from './types';
import type { SelectionBasket, SelectionKind, SelectionRef } from '../selectionStore';

/** A basket holding one entry per named kind, so `counts` is easy to derive. */
function basketOf(kinds: SelectionKind[]): SelectionBasket {
  const picked: SelectionRef[] = kinds.map((kind, index) => ({
    kind,
    id: `${kind}-${index}`,
    name: `${kind} ${index}`,
    pickedAt: 1_700_000_000_000 + index,
  }));
  return { picked };
}

/** The same counts the store would derive — an empty kind is absent, not zero. */
function countsOf(basket: SelectionBasket): Partial<Record<SelectionKind, number>> {
  const counts: Partial<Record<SelectionKind, number>> = {};
  for (const ref of basket.picked) counts[ref.kind] = (counts[ref.kind] ?? 0) + 1;
  return counts;
}

/** A verb fixture: everything real except the work. */
function verb(overrides: Partial<BasketVerb> & Pick<BasketVerb, 'id' | 'needs'>): BasketVerb {
  return {
    label: overrides.id,
    title: `Do ${overrides.id}`,
    path: 'read',
    cost: () => ({ requests: 0, writes: 0 }),
    run: vi.fn(async () => ({ status: 'done' as const, summary: 'Done.' })),
    ...overrides,
  };
}

describe('buildVerbRegistry', () => {
  it('keys every verb by its own id', () => {
    for (const [key, registered] of Object.entries(buildVerbRegistry())) {
      expect(registered.id).toBe(key);
    }
  });

  it('gives every verb a full-sentence title distinct from its short label', () => {
    for (const registered of Object.values(buildVerbRegistry())) {
      expect(registered.label.length).toBeGreaterThan(0);
      // The title is the accessible name and carries the object; a title that is
      // merely the label again means the verb never said what it acts on.
      expect(registered.title.length).toBeGreaterThan(registered.label.length);
    }
  });

  it('names at least one object for every verb', () => {
    // A verb with no `needs` can never be gated, so it would render against an
    // empty basket — a verb with no object, which is exactly what is forbidden.
    for (const registered of Object.values(buildVerbRegistry())) {
      expect(registered.needs.length).toBeGreaterThan(0);
    }
  });

  it('gives every write verb a preflight, because that is what the cap bites on', () => {
    // `useVerbRun` enforces `RUN_WRITE_CAP` on the preflight's *measured*
    // `writes`. A write verb with no preflight would therefore reach the confirm
    // with no cap check at all — the cap would be accidentally true rather than
    // guaranteed. This is the guarantee.
    for (const registered of Object.values(buildVerbRegistry())) {
      if (registered.path === 'write') expect(registered.preflight).toBeTypeOf('function');
    }
  });

  it('has every write verb declare what it does and what it records', () => {
    // The confirm's colour and its reversibility sentence are derived from this
    // pair (`shared/reversibility`). A write without it would confirm with no
    // sentence at all — withheld, but a defect all the same.
    for (const registered of Object.values(buildVerbRegistry())) {
      if (registered.path === 'write') {
        expect(registered.write, registered.id).toBeDefined();
      } else {
        expect(registered.write, registered.id).toBeUndefined();
      }
    }
  });

  it('states why any extra condition withholds it', () => {
    // An empty partition explains itself; an extra condition does not, so a verb
    // that declares one must also declare the sentence naming it. Without this a
    // pane can only report a bare absence, which is the thing `docs/claims.md`
    // forbids.
    for (const registered of Object.values(buildVerbRegistry())) {
      if (registered.isAvailable) expect(registered.unavailableReason).toBeTruthy();
    }
  });

  it('quotes a non-negative cost for a basket it is available against', () => {
    const basket = basketOf(['user', 'group', 'app', 'rule', 'policy']);
    for (const registered of Object.values(buildVerbRegistry())) {
      const cost = registered.cost(basket);
      expect(cost.requests).toBeGreaterThanOrEqual(0);
      expect(cost.writes).toBeGreaterThanOrEqual(0);
      // Only a `write` verb may change anything.
      if (registered.path !== 'write') expect(cost.writes).toBe(0);
    }
  });
});

describe('verbsForPath', () => {
  it('returns one pane’s verbs, sorted by title rather than by glob order', () => {
    const registry = {
      z: verb({ id: 'z', needs: ['user'], path: 'read', title: 'Zebra report' }),
      a: verb({ id: 'a', needs: ['user'], path: 'read', title: 'Apple report' }),
      w: verb({ id: 'w', needs: ['user'], path: 'write', title: 'A write' }),
    };

    expect(verbsForPath(registry, 'read').map((entry) => entry.id)).toEqual(['a', 'z']);
    expect(verbsForPath(registry, 'write').map((entry) => entry.id)).toEqual(['w']);
    expect(verbsForPath(registry, 'convert')).toEqual([]);
  });
});

describe('isVerbAvailable', () => {
  it('needs every named partition to be non-empty', () => {
    const combo = verb({ id: 'combo', needs: ['user', 'group'] });

    const usersOnly = basketOf(['user']);
    expect(isVerbAvailable(combo, countsOf(usersOnly), usersOnly)).toBe(false);

    const both = basketOf(['user', 'group']);
    expect(isVerbAvailable(combo, countsOf(both), both)).toBe(true);
  });

  it('ignores partitions it did not ask for', () => {
    const single = verb({ id: 'single', needs: ['group'] });
    const mixed = basketOf(['group', 'policy']);
    expect(isVerbAvailable(single, countsOf(mixed), mixed)).toBe(true);
  });

  it('applies an extra condition only once `needs` is satisfied', () => {
    const extra = vi.fn(() => false);
    const picky = verb({ id: 'picky', needs: ['user'], isAvailable: extra });

    const empty = basketOf([]);
    expect(isVerbAvailable(picky, countsOf(empty), empty)).toBe(false);
    // Not consulted: `needs` already settled it, so the verb never pays for a
    // condition it cannot have an opinion about.
    expect(extra).not.toHaveBeenCalled();

    const users = basketOf(['user']);
    expect(isVerbAvailable(picky, countsOf(users), users)).toBe(false);
    expect(extra).toHaveBeenCalledWith(users);
  });
});

describe('availableVerbs', () => {
  it('omits what cannot run and keeps the order of what can', () => {
    const verbs = [
      verb({ id: 'first', needs: ['user'] }),
      verb({ id: 'combo', needs: ['user', 'group'] }),
      verb({ id: 'third', needs: ['user'] }),
    ];
    const basket = basketOf(['user']);

    expect(availableVerbs(verbs, countsOf(basket), basket).map((entry) => entry.id)).toEqual([
      'first',
      'third',
    ]);
  });

  it('lets a combination verb appear the moment its second partition fills', () => {
    const verbs = [verb({ id: 'combo', needs: ['user', 'group'] })];

    const before = basketOf(['user']);
    expect(availableVerbs(verbs, countsOf(before), before)).toEqual([]);

    const after = basketOf(['user', 'group']);
    expect(availableVerbs(verbs, countsOf(after), after).map((entry) => entry.id)).toEqual([
      'combo',
    ]);
  });
});

describe('missingKinds', () => {
  it('names which partitions are still empty, in `needs` order', () => {
    const combo = verb({ id: 'combo', needs: ['group', 'user'] });
    const basket = basketOf(['user']);
    expect(missingKinds(combo, countsOf(basket))).toEqual(['group']);
  });

  it('is empty once the verb can run', () => {
    const combo = verb({ id: 'combo', needs: ['group', 'user'] });
    const basket = basketOf(['group', 'user']);
    expect(missingKinds(combo, countsOf(basket))).toEqual([]);
  });
});
