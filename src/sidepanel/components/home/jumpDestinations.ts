/**
 * @module sidepanel/components/home/jumpDestinations
 * @description Where each resolvable entity kind sends the reader, and what the row says it will
 * do.
 *
 * @remarks
 * - The jump bar mixes result kinds in one list, so every result row names its destination on
 *   the right edge (`Groups ›`, `Rules ›`). The label is read from
 *   {@link module:sidepanel/tabs}' `TAB_DEFS` rather than written down here, so a renamed tab
 *   cannot leave Go to and the jump row disagreeing.
 * - This is the side-panel half of a split. {@link module:shared/utils/oktaId} classifies an id
 *   and knows nothing about tabs, so `src/shared/` stays free of `src/sidepanel/` imports.
 * - This table says which tab *owns* a kind. Whether that tab can currently be opened at a
 *   specific entity is {@link module:sidepanel/contexts/NavigationContext}'s `canNavigateTo`,
 *   and a caller asks both.
 */
import type { JumpKind, JumpResult } from '../../hooks/useJumpResolver';
import type { OktaAdminTarget } from '../../../shared/utils/oktaUrl';
import type { EntityType } from '../../contexts/NavigationContext';
import { TAB_DEFS, type TabType } from '../../tabs';
import type { IconType } from '../shared/Icon';

/**
 * Compile-time proof that every {@link JumpKind} is a navigable
 * {@link EntityType}. The two unions are declared independently (one is what
 * the panel can search for, the other what it can navigate to), so this
 * assignment fails to compile if their spellings diverge.
 */
const KIND_TO_ENTITY_TYPE: Record<JumpKind, EntityType> = {
  group: 'group',
  user: 'user',
  app: 'app',
  rule: 'rule',
  policy: 'policy',
};

/** The tab that owns each searchable entity kind. */
export const DESTINATION_TAB: Readonly<Record<JumpKind, TabType>> = {
  group: 'groups',
  user: 'users',
  app: 'apps',
  rule: 'rules',
  policy: 'policies',
};

/**
 * Glyph shown at the head of a jump result row, from the
 * {@link module:sidepanel/components/shared/Icon} registry. These match the
 * rail's glyphs, so a row and the tab it opens look like the same place.
 */
export const KIND_ICON: Readonly<Record<JumpKind, IconType>> = {
  group: 'users',
  user: 'user',
  app: 'app',
  rule: 'bolt',
  policy: 'shield',
};

/**
 * The destination tab's visible name, for a result row's right edge.
 *
 * @param kind - The resolved entity kind.
 * @returns The owning tab's label exactly as the tab registry spells it (`Groups`,
 * `Rules`, `Users`, `Apps`). The caller supplies the trailing chevron.
 *
 * @example
 * ```tsx
 * <span>{destinationLabel('rule')} ›</span>   // "Rules ›"
 * ```
 */
export function destinationLabel(kind: JumpKind): string {
  const tab = DESTINATION_TAB[kind];
  // TAB_DEFS always contains every TabType; the fallback exists so a future tab
  // removal degrades to something readable instead of `undefined`.
  return TAB_DEFS.find((def) => def.id === tab)?.label ?? tab;
}

/**
 * The navigation target for a resolved kind.
 *
 * A pass-through today, because {@link JumpKind} and {@link EntityType} share
 * spellings, but it gives callers one named place to go through, so a future
 * divergence is a change here rather than at every call site.
 *
 * @param kind - The resolved entity kind.
 * @returns The {@link EntityType} to hand to `navigateTo`.
 */
export function navigationTarget(kind: JumpKind): EntityType {
  return KIND_TO_ENTITY_TYPE[kind];
}

/**
 * The Admin Console deep-link target for a resolved row, when one exists.
 *
 * One table for both palettes, which degrade an unreachable row to an Okta link
 * rather than a control that only refuses. An app link additionally needs the
 * app *type* key (`JumpResult.appName`) to build
 * `/admin/app/{name}/instance/{id}`.
 *
 * `rule` and `policy` return `null`: the Admin Console has no single-entity
 * route for either.
 *
 * @param result - The resolved row.
 * @returns The target to hand {@link module:shared/utils/oktaUrl.oktaAdminEntityUrl},
 * or `null` when the kind has no admin-console page.
 */
export function oktaAdminTargetFor(result: JumpResult): OktaAdminTarget | null {
  switch (result.kind) {
    case 'group':
      return { type: 'group', id: result.id };
    case 'user':
      return { type: 'user', id: result.id };
    case 'app':
      return { type: 'app', id: result.id, name: result.appName };
    case 'rule':
    case 'policy':
      return null;
  }
}
