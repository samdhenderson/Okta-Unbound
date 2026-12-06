/**
 * @module sidepanel/selection/verbs/registry
 * @description Auto-assembles the available {@link BasketVerb} definitions, and
 * answers the two questions every pane asks of them: which verbs live here, and
 * which of those this basket can actually run.
 *
 * @remarks
 * - Every module under `./definitions/` that default-exports a {@link BasketVerb} or an
 *   array of them is registered automatically via `import.meta.glob`, mirroring
 *   `sidepanel/export/registry`. Adding a verb is adding one file; nothing here changes.
 * - Unlike the export registry this takes no dependencies. A verb receives its
 *   {@link VerbContext} when it runs, so a pane can list verbs while holding no API at all.
 */
import type { BasketVerb, VerbPath } from './types';
import type { SelectionBasket, SelectionKind } from '../selectionStore';

/** What one definition module may default-export. */
type VerbExport = BasketVerb | BasketVerb[];

/** A definition module: default-exports one verb or several. */
interface VerbModule {
  default: VerbExport;
}

// Eagerly import every definition module (excluding co-located tests).
// Vite/Vitest/Storybook all resolve this at build time.
const verbModules = import.meta.glob<VerbModule>(
  ['./definitions/*.ts', '!./definitions/*.test.ts'],
  { eager: true },
);

/**
 * Build the verb registry keyed by {@link BasketVerb.id}.
 *
 * @returns A map of verb id → verb.
 */
export function buildVerbRegistry(): Record<string, BasketVerb> {
  const verbs = Object.values(verbModules).flatMap((mod) =>
    Array.isArray(mod.default) ? mod.default : [mod.default],
  );
  return Object.fromEntries(verbs.map((verb) => [verb.id, verb]));
}

/**
 * The verbs of one pane, sorted by `title` so the order does not depend on
 * filesystem glob ordering.
 *
 * @param registry - From {@link buildVerbRegistry}.
 * @param path - Which pane is asking.
 * @returns Every verb that belongs to that pane, whether or not it is available.
 */
export function verbsForPath(registry: Record<string, BasketVerb>, path: VerbPath): BasketVerb[] {
  return Object.values(registry)
    .filter((verb) => verb.path === path)
    .sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * Whether one verb can run against this basket.
 *
 * Every kind in {@link BasketVerb.needs} must be non-empty, and any extra
 * {@link BasketVerb.isAvailable} condition must hold. A verb that fails this is
 * **omitted** by its pane, never rendered disabled (`docs/claims.md`).
 *
 * @param verb - The verb to test.
 * @param counts - Entities ticked per kind; an empty kind is absent, not zero.
 * @param basket - The basket, for the optional extra condition.
 */
export function isVerbAvailable(
  verb: BasketVerb,
  counts: Partial<Record<SelectionKind, number>>,
  basket: SelectionBasket,
): boolean {
  const hasEveryKind = verb.needs.every((kind) => (counts[kind] ?? 0) > 0);
  if (!hasEveryKind) return false;
  return verb.isAvailable?.(basket) ?? true;
}

/**
 * The subset of `verbs` this basket can run, in the order given.
 *
 * @param verbs - Usually the output of {@link verbsForPath}.
 * @param counts - Entities ticked per kind.
 * @param basket - The basket.
 */
export function availableVerbs(
  verbs: readonly BasketVerb[],
  counts: Partial<Record<SelectionKind, number>>,
  basket: SelectionBasket,
): BasketVerb[] {
  return verbs.filter((verb) => isVerbAvailable(verb, counts, basket));
}

/**
 * The kinds a verb is still waiting on, in `needs` order.
 *
 * This is what lets a pane say *which* partition is empty rather than reporting
 * a bare absence: the reason for the absence, not just the absence (`docs/claims.md`).
 *
 * @param verb - The unavailable verb.
 * @param counts - Entities ticked per kind.
 * @returns The empty partitions, or `[]` when `needs` is satisfied.
 */
export function missingKinds(
  verb: BasketVerb,
  counts: Partial<Record<SelectionKind, number>>,
): SelectionKind[] {
  return verb.needs.filter((kind) => (counts[kind] ?? 0) === 0);
}
