/**
 * @module sidepanel/selection/collectionNames
 * @description Turning a saved collection back into basket entries, which means
 * turning ids back into names.
 *
 * A collection stores ids, and a display name only for users who were saved with
 * one ({@link module:sidepanel/selection/collectionStore} explains why the
 * asymmetry is arithmetic rather than squeamishness). So loading one is a
 * name-resolution problem, and this module is the part of it that can be decided
 * without touching the network — a pure planner over a caller-supplied lookup.
 *
 * The planner exists separately from the hook that feeds it so the interesting
 * behaviour is testable with no React, no `chrome`, and no Okta: what resolves
 * locally, what needs a request, and what cannot be named at all.
 *
 * ## Why an unnameable row refuses the whole load
 *
 * A basket entry must carry a display name — that is what renders a reviewable
 * row, and `SelectionRef.name` is not optional. A row whose name cannot be found
 * therefore cannot enter the basket at all, and the choice is between loading
 * the rest and refusing everything.
 *
 * It refuses everything. Loading 1,180 of 1,200 people and saying so is honest
 * about the number but not about the *cohort*: the next thing that happens to a
 * loaded collection is a bulk write, and a write that silently misses twenty
 * people is the failure this whole feature exists to prevent. That matches what
 * the basket already does — `applyAddMany` and `applyReplaceKind` refuse whole
 * rather than truncate, for the same reason.
 */
import type { CollectionRow } from './collectionStore';
import type { SelectionKind, SelectionRef } from './selectionStore';

/** A basket entry, before the store stamps it with a pick time. */
export type UnstampedRef = Omit<SelectionRef, 'pickedAt'>;

/**
 * A local name lookup, supplied by the caller.
 *
 * Three-valued on purpose, mirroring `useOrgEntityIndex.lookup`: a name, or
 * `'absent'` for "this source is authoritative and has no such entity", or
 * `'unknown'` for "this source cannot answer". The difference decides whether a
 * row is worth a request, and collapsing them would either spend requests on
 * entities that do not exist or give up on entities that do.
 */
export type LocalName =
  { status: 'named'; name: string } | { status: 'absent' } | { status: 'unknown' };

/** Resolves a name without touching the network, or says it cannot. */
export type LocalNameSource = (kind: SelectionKind, id: string) => LocalName;

/** What loading a collection will take. */
export interface LoadPlan {
  /** Rows that already have a name — from storage, or from a local source. */
  named: UnstampedRef[];
  /**
   * Rows that no local source could name, grouped by kind.
   *
   * These need a request. How many requests is a property of the kind, not of
   * the count: every policy arrives in one list fetch, while every user costs
   * one call of its own.
   */
  needsFetch: Partial<Record<SelectionKind, string[]>>;
  /**
   * Rows an authoritative local source says do not exist.
   *
   * A deleted group, a rule someone removed. Not worth a request — the answer
   * is already known, and it is "gone".
   */
  absent: CollectionRow[];
}

/** How many requests a plan's user partition will cost — one per user. */
export function userFetchCount(plan: LoadPlan): number {
  return plan.needsFetch.user?.length ?? 0;
}

/**
 * Decide what a load will take, without taking it.
 *
 * @param rows - The collection's saved rows.
 * @param localName - A lookup that answers from memory or says it cannot.
 * @returns The plan. `named` is in the collection's own row order, so a loaded
 * cohort reads the way it was saved.
 *
 * @example
 * ```ts
 * const plan = planLoad(collection.rows, localName);
 * if (userFetchCount(plan) > 0) await confirmCost(userFetchCount(plan));
 * ```
 */
export function planLoad(rows: CollectionRow[], localName: LocalNameSource): LoadPlan {
  const named: UnstampedRef[] = [];
  const needsFetch: Partial<Record<SelectionKind, string[]>> = {};
  const absent: CollectionRow[] = [];

  for (const row of rows) {
    // A stored name wins outright. It is what the reader saw when they saved,
    // and re-deriving it would spend a request to maybe disagree.
    if (row.name !== undefined && row.name.length > 0) {
      named.push({ kind: row.kind, id: row.id, name: row.name });
      continue;
    }

    const local = localName(row.kind, row.id);
    if (local.status === 'named') {
      named.push({ kind: row.kind, id: row.id, name: local.name });
    } else if (local.status === 'absent') {
      absent.push(row);
    } else {
      (needsFetch[row.kind] ??= []).push(row.id);
    }
  }

  return { named, needsFetch, absent };
}

/**
 * Fold fetched names into a plan, producing the basket entries to load.
 *
 * @param plan - The plan from {@link planLoad}.
 * @param rows - The collection's saved rows, so the original order is restored.
 * @param fetched - Names found by request, keyed `${kind}:${id}`.
 * @returns The entries when every row is named, or the rows that are still
 * unnamed. Never a partial cohort — see the module doc.
 */
export function applyFetchedNames(
  plan: LoadPlan,
  rows: CollectionRow[],
  fetched: ReadonlyMap<string, string>,
): { refs: UnstampedRef[]; unnamed: CollectionRow[] } {
  const byId = new Map(plan.named.map((ref) => [`${ref.kind}:${ref.id}`, ref.name]));
  const refs: UnstampedRef[] = [];
  const unnamed: CollectionRow[] = [];

  for (const row of rows) {
    const key = `${row.kind}:${row.id}`;
    const name = byId.get(key) ?? fetched.get(key);
    if (name === undefined || name.length === 0) unnamed.push(row);
    else refs.push({ kind: row.kind, id: row.id, name });
  }

  return { refs, unnamed };
}
