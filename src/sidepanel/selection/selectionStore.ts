/**
 * @module sidepanel/selection/selectionStore
 * @description The selection basket: the entities the reader has ticked, across
 * every rung, waiting for a verb to spend them on.
 *
 * A bulk edit needs a cohort before it can write anything — everyone in Marketing
 * whose department becomes Advertising, everyone in one role whose titles drifted
 * apart. Assembling that cohort is its own act, and it does not happen on one
 * screen: a reader ticks people in a group's filtered member list, adds two more
 * from a search, remembers a rule that also needs looking at, and only then goes
 * looking for the verb.
 *
 * ## One basket, partitioned by kind
 *
 * There is one basket, not one per rung, and an entry is keyed by `{kind, id}`.
 * That single fact is what makes selection work on *embedded* lists for free:
 * ticking the same person on the Users rung and inside a group's member list
 * produces **one** entry, because it is one `{kind: 'user', id}`. Selection is a
 * property of the entity, not of the list that happens to be drawing it.
 *
 * Kinds are partitions rather than separate baskets because the verbs differ by
 * kind — a department rename means nothing to a rule — but the *assembling*
 * doesn't, and a reader who has ticked three users and a group should see one
 * count, not two widgets.
 *
 * ## Session-only, and why that is not a shortcut
 *
 * This store holds its basket in memory and writes nothing to disk.
 * {@link module:shared/storage/workingSetStore} persists, and is entitled to:
 * it is bounded at twenty rows per org by construction. A basket has no such
 * bound. The Marketing rename banks around 1,200 display names, which in this app
 * are usually email addresses, and `chrome.storage` is plaintext with no TTL
 * (`docs/security.md`) — persisting the basket would leave that list readable on
 * disk across browser restarts as a side effect of a cohort the reader assembled
 * for one afternoon.
 *
 * A cohort worth keeping is kept deliberately, as a **saved set**, which is a
 * named thing the reader asked for rather than a by-product of ticking boxes.
 *
 * ## Why a module store rather than a context
 *
 * The count renders in the panel top, which `App` draws as a **sibling** of every
 * tab, while the ticking happens deep inside those tabs. A provider mounted
 * inside `App`'s tree could not be read by `App`'s own body, and
 * `docs/state-management.md` holds the panel to four contexts. This is the shape
 * `sidepanel/cache/entityCache` and {@link module:sidepanel/hooks/useRefreshSubject}
 * already use for panel-wide session state, and there is exactly one side panel
 * per browser profile.
 *
 * ## What an entry carries, and what it deliberately does not
 *
 * `kind`, `id`, `name`, `pickedAt`. No email, no status, no profile — the name is
 * what renders a reviewable row and nothing else is needed to hold a place in a
 * list. Nothing here logs a name; codes and counts only.
 */
import { createLogger } from '../../shared/utils/logger';
import type { EntityType } from '../contexts/NavigationContext';

const log = createLogger('SelectionStore');

/**
 * What a basket can hold. Deliberately {@link EntityType} itself rather than a
 * parallel union: a basket entry is the same kind of thing a deep link or a
 * breadcrumb names, and two unions that must agree eventually disagree.
 */
export type SelectionKind = EntityType;

/**
 * How many entries one kind may hold.
 *
 * A backstop, not a UX opinion — the same framing as `PINNED_LIMIT`. It sits far
 * above any real cohort (the largest driving case is around 1,200 users) so that
 * it never arbitrates a reader's decision; it exists so a runaway Select-all
 * cannot grow the basket without bound.
 */
export const SELECTION_LIMIT = 2000;

/** One ticked entity. */
export interface SelectionRef {
  /** Which partition it falls in, and which verbs can reach it. */
  kind: SelectionKind;
  /** Okta id — the identity of the entry, wherever it was ticked. */
  id: string;
  /** Display name, as it read when ticked. */
  name: string;
  /** Epoch millis of the tick. */
  pickedAt: number;
}

/**
 * The basket.
 *
 * An object with one field rather than a bare array, so that a later
 * query-backed selection — "everyone matching this filter", resolved at
 * preflight instead of enumerated now — can arrive as a sibling field without
 * moving anything that reads `picked` today.
 */
export interface SelectionBasket {
  /** Explicitly ticked entities, in pick order. */
  picked: SelectionRef[];
}

/** An empty basket. Shared, so an untouched store has a stable snapshot. */
export const EMPTY_BASKET: SelectionBasket = { picked: [] };

/** Whether two references point at the same entity. */
const same = (a: { kind: SelectionKind; id: string }, b: { kind: SelectionKind; id: string }) =>
  a.kind === b.kind && a.id === b.id;

/** How many entries a basket already holds of one kind. */
export function countOfKind(basket: SelectionBasket, kind: SelectionKind): number {
  return basket.picked.reduce((n, ref) => (ref.kind === kind ? n + 1 : n), 0);
}

/**
 * The per-kind breakdown, for the chrome's count and the management surface's
 * sections.
 *
 * Kinds with nothing ticked are **absent from the result**, not present as zero:
 * an empty partition is a section that should not be drawn, and `0` in a summary
 * is a fact nobody asked for (`docs/claims.md`).
 *
 * @param basket - The basket to summarize.
 * @returns One entry per non-empty kind.
 */
export function countsByKind(basket: SelectionBasket): Partial<Record<SelectionKind, number>> {
  const counts: Partial<Record<SelectionKind, number>> = {};
  for (const ref of basket.picked) counts[ref.kind] = (counts[ref.kind] ?? 0) + 1;
  return counts;
}

/**
 * Whether an entity is in the basket.
 *
 * @param basket - The basket to ask.
 * @param kind - The entity's kind.
 * @param id - The entity's Okta id.
 */
export function isPicked(basket: SelectionBasket, kind: SelectionKind, id: string): boolean {
  return basket.picked.some((ref) => same(ref, { kind, id }));
}

/**
 * Tick or untick one entity, whichever it is not already.
 *
 * @param basket - The current basket.
 * @param ref - The entity, with the name and timestamp to record if it is added.
 * @returns A new basket, or the same one when the cap refuses the addition.
 */
export function applyToggle(basket: SelectionBasket, ref: SelectionRef): SelectionBasket {
  if (isPicked(basket, ref.kind, ref.id)) return applyRemove(basket, ref);
  if (countOfKind(basket, ref.kind) >= SELECTION_LIMIT) {
    log.warn('Selection limit reached', {
      code: 'selection_limit_reached',
      kind: ref.kind,
      limit: SELECTION_LIMIT,
    });
    return basket;
  }
  return { picked: [...basket.picked, ref] };
}

/** What a bulk add did. */
export interface AddOutcome {
  /** The resulting basket — unchanged when the batch was refused. */
  basket: SelectionBasket;
  /** How many of `refs` were newly ticked. */
  added: number;
  /** How many were already in the basket, and so cost nothing. */
  alreadyPicked: number;
  /**
   * How many were refused by {@link SELECTION_LIMIT}.
   *
   * All or nothing: a batch that would cross the cap adds **none** of its rows.
   * Truncating to fit would leave the basket holding a cohort nobody chose while
   * every count downstream still read as complete, which is the confidently-wrong
   * claim `docs/claims.md` forbids. Refusing lets the surface say what happened.
   */
  refused: number;
}

/**
 * Tick many entities at once — a Select-all over a filtered list.
 *
 * @param basket - The current basket.
 * @param refs - The entities to add. Duplicates of entries already held are
 * counted and skipped rather than re-dated: the tick that matters is the first.
 * @returns The outcome, including whether the cap refused the whole batch.
 */
export function applyAddMany(basket: SelectionBasket, refs: SelectionRef[]): AddOutcome {
  const fresh = refs.filter((ref) => !isPicked(basket, ref.kind, ref.id));
  const alreadyPicked = refs.length - fresh.length;
  if (fresh.length === 0) return { basket, added: 0, alreadyPicked, refused: 0 };

  // Check per kind, because the cap is per kind: a batch of users must not be
  // refused by a basket that is full of groups.
  const wouldExceed = [...new Set(fresh.map((ref) => ref.kind))].some(
    (kind) =>
      countOfKind(basket, kind) + fresh.filter((ref) => ref.kind === kind).length > SELECTION_LIMIT,
  );
  if (wouldExceed) {
    log.warn('Bulk selection refused: over the limit', {
      code: 'selection_bulk_refused',
      count: fresh.length,
      limit: SELECTION_LIMIT,
    });
    return { basket, added: 0, alreadyPicked, refused: fresh.length };
  }
  return {
    basket: { picked: [...basket.picked, ...fresh] },
    added: fresh.length,
    alreadyPicked,
    refused: 0,
  };
}

/**
 * Replace one partition wholesale — a Select-all over a filtered view, or
 * loading a saved set.
 *
 * **Atomic on purpose.** The obvious spelling, `applyClearKind` then
 * `applyAddMany`, has a defect that only shows up at the cap: the clear lands
 * first, so a batch the cap then refuses leaves the partition *emptied* rather
 * than untouched. A reader who pressed Select-all on too large a filter would
 * lose the cohort they had already assembled and be told "none were added",
 * which is true and useless. Here the cap is checked against the replacement set
 * before anything is discarded, so a refusal is a genuine no-op.
 *
 * Checking against the replacement alone — rather than the partition plus the
 * replacement — is also the only correct reading: the old entries are going
 * away, so they cannot be what makes the new ones not fit.
 *
 * @param basket - The current basket.
 * @param kind - Which partition to replace.
 * @param refs - What it should now contain.
 * @returns The outcome. `alreadyPicked` counts entries that survive the replace,
 * so a reader is not told they added rows that were already there.
 */
export function applyReplaceKind(
  basket: SelectionBasket,
  kind: SelectionKind,
  refs: SelectionRef[],
): AddOutcome {
  if (refs.length > SELECTION_LIMIT) {
    log.warn('Replace refused: over the limit', {
      code: 'selection_replace_refused',
      kind,
      count: refs.length,
      limit: SELECTION_LIMIT,
    });
    return { basket, added: 0, alreadyPicked: 0, refused: refs.length };
  }
  const held = new Set(basket.picked.filter((ref) => ref.kind === kind).map((ref) => ref.id));
  const alreadyPicked = refs.reduce((n, ref) => (held.has(ref.id) ? n + 1 : n), 0);
  return {
    basket: { picked: [...basket.picked.filter((ref) => ref.kind !== kind), ...refs] },
    added: refs.length - alreadyPicked,
    alreadyPicked,
    refused: 0,
  };
}

/**
 * Untick one entity.
 *
 * @param basket - The current basket.
 * @param ref - Which entity to drop.
 * @returns A new basket, or the same one when it was not held.
 */
export function applyRemove(
  basket: SelectionBasket,
  ref: { kind: SelectionKind; id: string },
): SelectionBasket {
  const picked = basket.picked.filter((entry) => !same(entry, ref));
  return picked.length === basket.picked.length ? basket : { picked };
}

/**
 * Untick many entities of one kind at once — a list's *Deselect shown*.
 *
 * Scoped to the ids given and to one kind, never the partition: a reader who
 * narrowed a list and pressed Deselect meant the rows in front of them, not the
 * people they ticked on another screen.
 *
 * @param basket - The current basket.
 * @param kind - Which partition the ids belong to.
 * @param ids - The entities to drop. Ids not held are ignored.
 * @returns A new basket, or the same one when none of the ids was held.
 */
export function applyRemoveMany(
  basket: SelectionBasket,
  kind: SelectionKind,
  ids: readonly string[],
): SelectionBasket {
  const dropping = new Set(ids);
  const picked = basket.picked.filter((ref) => ref.kind !== kind || !dropping.has(ref.id));
  return picked.length === basket.picked.length ? basket : { picked };
}

/**
 * Empty one partition, leaving the others alone.
 *
 * @param basket - The current basket.
 * @param kind - Which partition to clear.
 * @returns A new basket, or the same one when that partition was already empty.
 */
export function applyClearKind(basket: SelectionBasket, kind: SelectionKind): SelectionBasket {
  const picked = basket.picked.filter((ref) => ref.kind !== kind);
  return picked.length === basket.picked.length ? basket : { picked };
}

/**
 * In-memory selection basket. Prefer the {@link selectionStore} singleton over
 * constructing new instances; the tests build their own to stay isolated.
 */
export class SelectionStore {
  private basket: SelectionBasket = EMPTY_BASKET;
  private origin: string | null = null;
  private listeners = new Set<() => void>();

  private commit(next: SelectionBasket): SelectionBasket {
    if (next === this.basket) return this.basket;
    this.basket = next;
    for (const listener of this.listeners) listener();
    return this.basket;
  }

  /**
   * The current basket. Stable by identity between changes, so
   * `useSyncExternalStore` can use it directly.
   */
  getSnapshot(): SelectionBasket {
    return this.basket;
  }

  /**
   * Subscribe to every change.
   *
   * @param listener - Called after the basket changes; read it with
   * {@link SelectionStore.getSnapshot}.
   * @returns An unsubscribe function.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Declare which org the panel is connected to, emptying the basket when that
   * changes.
   *
   * An admin who works two Okta orgs must never carry one org's people into the
   * other — the ids would not resolve, and a cohort silently half-belonging to a
   * previous connection is worse than an empty one. The same rule
   * `workingSetStore` scopes by origin for, enforced here by discarding rather
   * than partitioning: nothing is persisted, so there is no second org's basket
   * to come back to.
   *
   * A *first* origin, arriving while the basket is empty, is not a change.
   *
   * @param origin - Okta org origin, or `null` while it is unknown.
   */
  setOrigin(origin: string | null): void {
    if (origin === this.origin) return;
    const previous = this.origin;
    this.origin = origin;
    // An origin resolving from `null` for the first time is the connection
    // settling, not a move between orgs, so it must not discard a basket the
    // reader assembled while it was still resolving.
    if (previous === null) return;
    if (this.basket.picked.length > 0) {
      log.info('Cleared the selection basket: the org changed', {
        code: 'selection_cleared_origin_change',
        count: this.basket.picked.length,
      });
    }
    this.commit(EMPTY_BASKET);
  }

  /**
   * Tick or untick one entity.
   *
   * @param ref - The entity, minus its timestamp.
   * @param now - Current epoch millis, injected so ordering is testable.
   * @returns The resulting basket.
   */
  toggle(ref: Omit<SelectionRef, 'pickedAt'>, now = Date.now()): SelectionBasket {
    return this.commit(applyToggle(this.basket, { ...ref, pickedAt: now }));
  }

  /**
   * Tick many entities at once.
   *
   * @param refs - The entities, minus their timestamps.
   * @param now - Current epoch millis.
   * @returns The outcome, so the caller can report a refusal rather than
   * silently showing a short count.
   */
  addMany(refs: Omit<SelectionRef, 'pickedAt'>[], now = Date.now()): AddOutcome {
    const outcome = applyAddMany(
      this.basket,
      refs.map((ref) => ({ ...ref, pickedAt: now })),
    );
    this.commit(outcome.basket);
    return outcome;
  }

  /**
   * Untick one entity.
   *
   * @param ref - Which entity to drop.
   * @returns The resulting basket.
   */
  remove(ref: { kind: SelectionKind; id: string }): SelectionBasket {
    return this.commit(applyRemove(this.basket, ref));
  }

  /**
   * Untick many entities of one kind.
   *
   * @param kind - Which partition the ids belong to.
   * @param ids - The entities to drop.
   * @returns The resulting basket.
   */
  removeMany(kind: SelectionKind, ids: readonly string[]): SelectionBasket {
    return this.commit(applyRemoveMany(this.basket, kind, ids));
  }

  /**
   * Replace one partition wholesale.
   *
   * @param kind - Which partition to replace.
   * @param refs - What it should now contain, minus their timestamps.
   * @param now - Current epoch millis.
   * @returns The outcome. A refusal leaves the partition exactly as it was.
   */
  replaceKind(
    kind: SelectionKind,
    refs: Omit<SelectionRef, 'pickedAt'>[],
    now = Date.now(),
  ): AddOutcome {
    const outcome = applyReplaceKind(
      this.basket,
      kind,
      refs.map((ref) => ({ ...ref, pickedAt: now })),
    );
    this.commit(outcome.basket);
    return outcome;
  }

  /**
   * Empty one partition.
   *
   * @param kind - Which partition to clear.
   * @returns The resulting basket.
   */
  clearKind(kind: SelectionKind): SelectionBasket {
    return this.commit(applyClearKind(this.basket, kind));
  }

  /**
   * Empty the whole basket.
   *
   * @returns The resulting basket.
   */
  clearAll(): SelectionBasket {
    return this.commit(EMPTY_BASKET);
  }
}

/** Shared singleton — one side panel, one basket. */
export const selectionStore = new SelectionStore();
