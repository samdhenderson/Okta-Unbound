/**
 * @module sidepanel/components/users/comparison/attributeParity
 * @description The pure row model behind the comparison's Attributes dimension: a value diff, not
 * a set diff.
 *
 * @remarks
 * - A row is a derived fact and never carries edit state. The Attributes tab's editors keep their
 *   own drafts and join back by `name`, and `verdict` states what Okta holds, so an unsaved
 *   keystroke never moves it.
 * - Attributes feed no part of `overallSimilarity`, which averages the groups and apps Jaccard
 *   terms only.
 * - Categories, order, labels and visibility come from the same {@link ProfileDisplayConfig} the
 *   Profile pane uses, and category resolution matches `profileAttributeBlocks`: an assignment
 *   pointing at a deleted category falls to Uncategorized in both places.
 * - Names, labels and values are untrusted tenant data and frequently PII. Nothing here logs;
 *   security-sensitive keys are filtered upstream by `allProfileAttributes`.
 */
import type { OktaUser } from '../../../../shared/types';
import type { OktaUserProfileSchema } from '../../../../shared/schemas/okta';
import type { ProfileDisplayConfig } from '../../../../shared/storage/profileDisplayStore';
import {
  allProfileAttributes,
  type AttributeDescriptor,
  type AttributeKind,
} from '../profileAttributes';
import { UNCATEGORIZED } from '../profileAttributeBlocks';

/**
 * How one attribute's two values relate.
 *
 * - `same`: both sides non-empty and equal.
 * - `differs`: both sides non-empty and unequal.
 * - `onlyContext` / `onlyCompared`: exactly one side has a value.
 * - `bothEmpty`: the attribute exists in the org but is unset on both users.
 *
 * Only the middle three count as a difference (see {@link isDifference}):
 * `bothEmpty` is an absence of information, not a disagreement.
 */
export type AttributeVerdict = 'same' | 'differs' | 'onlyContext' | 'onlyCompared' | 'bothEmpty';

/** One attribute, and how the two users' values for it compare. */
export interface AttributeParityRow {
  /**
   * {@link AttributeDescriptor.key}: `'status'` for a top-level field, `'profile.<name>'` for a
   * profile one.
   */
  readonly key: string;
  /**
   * The attribute's bare Okta name: the join key the config, the rule reads and the schema all
   * share. **Untrusted.**
   */
  readonly name: string;
  /** Human label from the schema, or a humanized name. **Untrusted**: render escaped, never log. */
  readonly label: string;
  /** Which source the attribute came from. */
  readonly kind: AttributeKind;
  /**
   * The context user's (baseline's) stringified value; `''` when unset. **Untrusted, frequently
   * PII.**
   */
  readonly contextValue: string;
  /** The compared user's stringified value; `''` when unset. **Untrusted, frequently PII.** */
  readonly comparedValue: string;
  /** How the two values relate. */
  readonly verdict: AttributeVerdict;
  /** The category this attribute lands in, or {@link UNCATEGORIZED} (`''`). */
  readonly categoryKey: string;
  /** `true` only on rows in {@link AttributeParityResult.hiddenRows}. */
  readonly hiddenByConfig: boolean;
}

/**
 * The Attributes dimension for one pair of users. `rows` and `hiddenRows` are
 * disjoint and identically ordered; hidden rows are kept and counted rather than
 * dropped, so the UI can say what it is not showing.
 */
export interface AttributeParityResult {
  /** Rows the admin's configuration makes visible, differences first. */
  readonly rows: AttributeParityRow[];
  /** Rows `config.hidden` suppresses, kept whole so the UI can reveal them on demand. */
  readonly hiddenRows: AttributeParityRow[];
  /**
   * How many of {@link hiddenRows} actually differ: the number behind "3 differing attributes
   * hidden by your display config".
   */
  readonly hiddenDifferences: number;
  /**
   * How many of {@link rows} differ. Hidden differences are counted separately, so the two sum to
   * the total.
   */
  readonly differenceCount: number;
}

/**
 * Whether a verdict represents something an admin might act on. One definition,
 * used by the ordering and both counts, so they cannot disagree.
 */
function isDifference(verdict: AttributeVerdict): boolean {
  return verdict === 'differs' || verdict === 'onlyContext' || verdict === 'onlyCompared';
}

/** Classify one attribute from its two stringified values. */
function verdictOf(contextValue: string, comparedValue: string): AttributeVerdict {
  const contextEmpty = contextValue === '';
  const comparedEmpty = comparedValue === '';
  if (contextEmpty && comparedEmpty) return 'bothEmpty';
  if (comparedEmpty) return 'onlyContext';
  if (contextEmpty) return 'onlyCompared';
  return contextValue === comparedValue ? 'same' : 'differs';
}

/**
 * Index one user's inventory by Okta name, first occurrence winning. Keyed by
 * `name`, not `key`, because that is the vocabulary the config's `assign`,
 * `attrOrder` and `hidden` maps speak.
 */
function indexByName(
  descriptors: readonly AttributeDescriptor[],
): Map<string, AttributeDescriptor> {
  const byName = new Map<string, AttributeDescriptor>();
  for (const descriptor of descriptors) {
    if (!byName.has(descriptor.name)) byName.set(descriptor.name, descriptor);
  }
  return byName;
}

/**
 * Compare two users attribute by attribute, honouring the admin's profile
 * display configuration. The row set is the **union** of both inventories, so an
 * attribute only one user carries still gets a row.
 *
 * @param contextUser - The baseline user (the left/`context` side).
 * @param schema - The org's profile schema, or `null` when that call failed;
 *   `allProfileAttributes` then falls back to the static base-attribute list.
 * @returns Visible rows, hidden rows, and the two difference counts. Rows are
 *   ordered differences first, then the config's `attrOrder`, then A–Z by label.
 */
export function attributeParityRows(
  contextUser: OktaUser,
  comparedUser: OktaUser,
  schema: OktaUserProfileSchema | null,
  config: ProfileDisplayConfig,
): AttributeParityResult {
  const contextByName = indexByName(allProfileAttributes(contextUser, schema));
  const comparedByName = indexByName(allProfileAttributes(comparedUser, schema));

  // Context order first, then whatever only the compared user carries — a
  // deterministic union that keeps the baseline's inventory as the spine.
  const names = [
    ...contextByName.keys(),
    ...[...comparedByName.keys()].filter((name) => !contextByName.has(name)),
  ];

  const categoryKeys = new Set(config.categories.map((category) => category.key));
  // A stale `attrOrder` entry (an attribute since removed from the org) simply
  // never matches, so it costs nothing but its index.
  const orderIndex = new Map(config.attrOrder.map((name, index) => [name, index]));

  const rows: AttributeParityRow[] = [];
  const hiddenRows: AttributeParityRow[] = [];

  for (const name of names) {
    // At least one side always has the descriptor; the other supplies `''`.
    const descriptor = contextByName.get(name) ?? comparedByName.get(name);
    if (!descriptor) continue;

    const contextValue = contextByName.get(name)?.value ?? '';
    const comparedValue = comparedByName.get(name)?.value ?? '';
    const verdict = verdictOf(contextValue, comparedValue);

    // `showEmpty` governs ONLY the rows where neither user has a value; a
    // one-sided value is a difference and survives regardless.
    if (verdict === 'bothEmpty' && !config.showEmpty) continue;

    const assigned = config.assign[name];
    const hidden = config.hidden[name] === true;

    const row: AttributeParityRow = {
      key: descriptor.key,
      name: descriptor.name,
      label: descriptor.label,
      kind: descriptor.kind,
      contextValue,
      comparedValue,
      verdict,
      categoryKey: assigned && categoryKeys.has(assigned) ? assigned : UNCATEGORIZED,
      hiddenByConfig: hidden,
    };

    if (hidden) hiddenRows.push(row);
    else rows.push(row);
  }

  const byDifferenceThenConfigOrder = (a: AttributeParityRow, b: AttributeParityRow): number => {
    const rank = (row: AttributeParityRow) => (isDifference(row.verdict) ? 0 : 1);
    const placed = (row: AttributeParityRow) => orderIndex.get(row.name) ?? Number.MAX_SAFE_INTEGER;
    return rank(a) - rank(b) || placed(a) - placed(b) || a.label.localeCompare(b.label);
  };

  rows.sort(byDifferenceThenConfigOrder);
  hiddenRows.sort(byDifferenceThenConfigOrder);

  return {
    rows,
    hiddenRows,
    hiddenDifferences: hiddenRows.filter((row) => isDifference(row.verdict)).length,
    differenceCount: rows.filter((row) => isDifference(row.verdict)).length,
  };
}
