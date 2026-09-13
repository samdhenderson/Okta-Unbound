/**
 * @module sidepanel/components/users/profileDisplayOps
 * @description Every edit the inline profile-display editor can make, expressed as
 * a pure transform from one {@link ProfileDisplayConfig} to the next.
 *
 * Two invariants earn this module its existence. **A map patch is always whole**:
 * `useProfileDisplayConfig`'s `mergeRecord` takes every known attribute from the
 * patch alone, so a one-key patch un-files every other attribute — hence
 * {@link completeAssign} / {@link completeHidden}. **`attrOrder` is partitioned in
 * section order**: the stored order is one flat array while the pane renders
 * sections, so every transform that can disturb placement rewrites `attrOrder` as
 * the concatenation of each section's members in {@link sectionOrder} order.
 */
import type {
  ProfileDisplayCategory,
  ProfileDisplayConfig,
} from '../../../shared/storage/profileDisplayStore';
import type { AttributeDescriptor } from './profileAttributes';
import { UNCATEGORIZED, UNCATEGORIZED_LABEL } from './profileAttributeBlocks';

/**
 * One keyboard move of an attribute.
 *
 * `up`/`down` move within the attribute's own section and step into the adjacent
 * section at its boundary — the end of the previous one, the start of the next —
 * so repeated presses walk the whole profile. `prev-section`/`next-section` jump
 * a whole section, appending to the end of the one they land in.
 */
export type AttributeStep = 'up' | 'down' | 'prev-section' | 'next-section';

/**
 * Derive a stable kebab-case key from an admin-typed category name, keeping it
 * unique against `taken`. Derived rather than randomised so the same name yields
 * the same key on any machine; a name with no key-safe characters falls back to a
 * positional key.
 */
export function categoryKeyFor(name: string, taken: ReadonlySet<string>): string {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `category-${taken.size + 1}`;
  if (!taken.has(slug)) return slug;
  let suffix = 2;
  while (taken.has(`${slug}-${suffix}`)) suffix += 1;
  return `${slug}-${suffix}`;
}

/** The category key an attribute resolves to, with a deleted category folded to Uncategorized. */
function resolveKey(config: ProfileDisplayConfig, name: string): string {
  const assigned = config.assign[name];
  if (!assigned) return UNCATEGORIZED;
  return config.categories.some((category) => category.key === assigned) ? assigned : UNCATEGORIZED;
}

/** The section an attribute is being moved into, with an unknown key folded to Uncategorized. */
function resolveTarget(config: ProfileDisplayConfig, key: string): string {
  if (!key) return UNCATEGORIZED;
  return config.categories.some((category) => category.key === key) ? key : UNCATEGORIZED;
}

/**
 * Every attribute name once, in the admin's order — the configured order first,
 * then anything the org has grown since. Mirrors `buildAttributeBlocks`: an
 * unplaced attribute is appended rather than dropped.
 */
function orderedNames(
  config: ProfileDisplayConfig,
  attributes: readonly AttributeDescriptor[],
): string[] {
  const known = new Set(attributes.map((attribute) => attribute.name));
  const ordered = [...new Set(config.attrOrder.filter((name) => known.has(name)))];
  const placed = new Set(ordered);
  for (const name of known) {
    if (!placed.has(name)) ordered.push(name);
  }
  return ordered;
}

/**
 * Rewrite `attrOrder` as each section's members, concatenated in section order.
 *
 * @param names - Every attribute name once, in the order to preserve *within* a
 *   section.
 */
function partition(config: ProfileDisplayConfig, names: readonly string[]): string[] {
  const buckets = new Map<string, string[]>();
  for (const name of names) {
    const key = resolveKey(config, name);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(name);
    else buckets.set(key, [name]);
  }
  return sectionOrder(config).flatMap((section) => buckets.get(section.key) ?? []);
}

/**
 * The complete attribute-to-category map, covering every attribute on the profile.
 * Whole rather than partial because the store merges a record patch by taking
 * every known attribute from the patch alone. An assignment to a category that no
 * longer exists resolves to {@link UNCATEGORIZED}.
 *
 * @param overrides - Placements to apply on top, keyed by attribute name.
 */
export function completeAssign(
  attributes: readonly AttributeDescriptor[],
  config: ProfileDisplayConfig,
  overrides: Readonly<Record<string, string>> = {},
): Record<string, string> {
  const assign: Record<string, string> = {};
  for (const attribute of attributes) {
    const override = overrides[attribute.name];
    assign[attribute.name] =
      override === undefined ? resolveKey(config, attribute.name) : resolveTarget(config, override);
  }
  return assign;
}

/**
 * The complete attribute-to-hidden map, covering every attribute on the profile —
 * including the visible ones, written explicitly as `false`. Same merge trap as
 * {@link completeAssign}.
 *
 * @param overrides - Visibility to apply on top, keyed by attribute name.
 */
export function completeHidden(
  attributes: readonly AttributeDescriptor[],
  config: ProfileDisplayConfig,
  overrides: Readonly<Record<string, boolean>> = {},
): Record<string, boolean> {
  const hidden: Record<string, boolean> = {};
  for (const attribute of attributes) {
    const override = overrides[attribute.name];
    hidden[attribute.name] =
      override === undefined ? config.hidden[attribute.name] === true : override;
  }
  return hidden;
}

/**
 * The sections the editor renders: the admin's categories, then Uncategorized.
 * Uncategorized is appended rather than stored so it can never be renamed,
 * reordered, or deleted.
 */
export function sectionOrder(config: ProfileDisplayConfig): ReadonlyArray<ProfileDisplayCategory> {
  return [...config.categories, { key: UNCATEGORIZED, name: UNCATEGORIZED_LABEL }];
}

/**
 * The attribute names filed under one section, in the admin's order.
 *
 * @returns `attrOrder` filtered to that section. An attribute with no assignment,
 *   or one filed under a since-deleted category, counts as Uncategorized — the
 *   same fallback `buildAttributeBlocks` applies.
 */
export function namesInSection(config: ProfileDisplayConfig, key: string): string[] {
  const section = resolveTarget(config, key);
  return config.attrOrder.filter((name) => resolveKey(config, name) === section);
}

/**
 * Where an attribute sits *within its own section* — the only position an admin
 * can see, and so the only one an announcement may quote.
 *
 * @returns The zero-based index in its section, or `-1` when `attrOrder` does not
 *   mention the attribute.
 */
export function indexOfAttribute(config: ProfileDisplayConfig, name: string): number {
  return namesInSection(config, resolveKey(config, name)).indexOf(name);
}

/**
 * Move one attribute into a section at a given position — the single transform
 * behind both a pointer drop and a keyboard move. Emits the whole `assign` map
 * and repartitions `attrOrder`.
 *
 * @param targetKey - The destination category key. One that names no existing
 *   category lands the attribute in Uncategorized.
 * @param index - The destination position within that section, clamped once the
 *   attribute has been lifted out of its old place.
 */
export function placeAttribute(
  config: ProfileDisplayConfig,
  attributes: readonly AttributeDescriptor[],
  name: string,
  targetKey: string,
  index: number,
): ProfileDisplayConfig {
  const target = resolveTarget(config, targetKey);
  const assign = completeAssign(attributes, config, { [name]: target });
  const placed: ProfileDisplayConfig = { ...config, assign };

  const names = orderedNames(placed, attributes).filter((candidate) => candidate !== name);
  const attrOrder: string[] = [];
  for (const section of sectionOrder(placed)) {
    const members = names.filter((candidate) => resolveKey(placed, candidate) === section.key);
    if (section.key === target) {
      members.splice(Math.min(Math.max(index, 0), members.length), 0, name);
    }
    attrOrder.push(...members);
  }

  return { ...placed, attrOrder };
}

/**
 * Move one attribute by a single keyboard step.
 *
 * @returns A new config, or **the same config object** when the step has nowhere
 *   to go, so a caller can tell "moved" from "at the edge" without diffing.
 */
export function stepAttribute(
  config: ProfileDisplayConfig,
  attributes: readonly AttributeDescriptor[],
  name: string,
  direction: AttributeStep,
): ProfileDisplayConfig {
  const sections = sectionOrder(config);
  const currentKey = resolveKey(config, name);
  const sectionIndex = sections.findIndex((section) => section.key === currentKey);
  if (sectionIndex === -1) return config;

  const members = namesInSection(config, currentKey);
  const position = members.indexOf(name);
  if (position === -1) return config;

  const previous = sections[sectionIndex - 1];
  const next = sections[sectionIndex + 1];

  switch (direction) {
    case 'up':
      if (position > 0) return placeAttribute(config, attributes, name, currentKey, position - 1);
      if (!previous) return config;
      return placeAttribute(
        config,
        attributes,
        name,
        previous.key,
        namesInSection(config, previous.key).length,
      );
    case 'down':
      if (position < members.length - 1) {
        return placeAttribute(config, attributes, name, currentKey, position + 1);
      }
      if (!next) return config;
      return placeAttribute(config, attributes, name, next.key, 0);
    case 'prev-section':
      if (!previous) return config;
      return placeAttribute(
        config,
        attributes,
        name,
        previous.key,
        namesInSection(config, previous.key).length,
      );
    case 'next-section':
      if (!next) return config;
      return placeAttribute(
        config,
        attributes,
        name,
        next.key,
        namesInSection(config, next.key).length,
      );
  }
}

/**
 * Move one category to a new position in the section list.
 *
 * @param index - Destination index among the categories, clamped. Uncategorized is
 *   not in that list and stays pinned last.
 * @returns A new config with `attrOrder` repartitioned. Unchanged when `key` names
 *   no category.
 */
export function moveCategory(
  config: ProfileDisplayConfig,
  key: string,
  index: number,
): ProfileDisplayConfig {
  const from = config.categories.findIndex((category) => category.key === key);
  if (from === -1) return config;

  const categories = [...config.categories];
  const [moved] = categories.splice(from, 1);
  categories.splice(Math.min(Math.max(index, 0), categories.length), 0, moved);

  const reordered: ProfileDisplayConfig = { ...config, categories };
  return { ...reordered, attrOrder: partition(reordered, config.attrOrder) };
}

/**
 * Rename one category. The key is left alone: every `assign` entry points at it,
 * so re-deriving it would orphan the category's membership.
 *
 * @returns A new config. Unchanged when `key` names no category.
 */
export function renameCategory(
  config: ProfileDisplayConfig,
  key: string,
  name: string,
): ProfileDisplayConfig {
  if (!config.categories.some((category) => category.key === key)) return config;
  return {
    ...config,
    categories: config.categories.map((category) =>
      category.key === key ? { ...category, name } : category,
    ),
  };
}

/**
 * Append a new, empty category, keyed by {@link categoryKeyFor}.
 *
 * @param name - The name the admin typed; trimmed. An empty name adds nothing.
 */
export function addCategory(config: ProfileDisplayConfig, name: string): ProfileDisplayConfig {
  const label = name.trim();
  if (label === '') return config;
  const taken = new Set(config.categories.map((category) => category.key));
  return {
    ...config,
    categories: [...config.categories, { key: categoryKeyFor(label, taken), name: label }],
  };
}

/**
 * Delete one category, returning its attributes to Uncategorized. `hidden` is not
 * touched, so the delete stays reversible: every attribute it held is still on
 * screen, one block further down.
 *
 * @returns A new config with the category gone, its members reading
 *   {@link UNCATEGORIZED}, and `attrOrder` repartitioned. Unchanged when `key`
 *   names no category.
 */
export function deleteCategory(
  config: ProfileDisplayConfig,
  attributes: readonly AttributeDescriptor[],
  key: string,
): ProfileDisplayConfig {
  if (!config.categories.some((category) => category.key === key)) return config;

  const categories = config.categories.filter((category) => category.key !== key);
  // Dropping the category first is what re-files its members: `completeAssign`
  // resolves an assignment naming no existing category to Uncategorized.
  const shortened: ProfileDisplayConfig = { ...config, categories };
  const freed: ProfileDisplayConfig = {
    ...shortened,
    assign: completeAssign(attributes, shortened),
  };
  return { ...freed, attrOrder: partition(freed, orderedNames(freed, attributes)) };
}

/**
 * Flip one attribute's visibility in the profile pane.
 *
 * @returns A new config carrying the whole `hidden` map. Placement is untouched —
 *   a hidden attribute keeps its row in the editor so it can be brought back.
 */
export function toggleHidden(
  config: ProfileDisplayConfig,
  attributes: readonly AttributeDescriptor[],
  name: string,
): ProfileDisplayConfig {
  return {
    ...config,
    hidden: completeHidden(attributes, config, { [name]: config.hidden[name] !== true }),
  };
}
