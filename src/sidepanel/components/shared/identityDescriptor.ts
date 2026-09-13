/**
 * @module sidepanel/components/shared/identityDescriptor
 * @description The descriptor a tab hands the header to describe the entity you are browsing.
 *
 * {@link sidepanel/components/shared/PageHeader.PageHeader} takes its identity
 * region as an opaque `ReactNode` and must not learn what a group or a user is,
 * but nor should each tab hand-roll that interior. The descriptor is the seam: a
 * **pure function** per entity kind turns the entity into this plain data, and
 * one shared renderer
 * ({@link sidepanel/components/shared/EntityIdentity.EntityIdentity}) turns the
 * data into markup. Adding an entity kind is one new pure function plus a unit
 * test, with no edit to anything shared.
 *
 * A builder **omits** a fact it cannot answer yet rather than emitting a zero —
 * a group's `usedInRuleCount` arrives only with the rules payload — and an empty
 * row is dropped, so the region shrinks to what is known. It carries no
 * `oktaOrigin` and no resolved URL: the tab renders
 * {@link sidepanel/components/shared/OpenInOktaLink.OpenInOktaLink} from
 * {@link EntityIdentityDescriptor.link} itself, which is what keeps builders pure.
 */
import type { IconType } from '../shared/Icon';
import type { OktaAdminTarget } from '../../../shared/utils/oktaUrl';
import type { BadgeVariant } from './Badge';

/** One fact in the header's expanded region. */
export type IdentityFact =
  /** A counted fact: `1,284 members`. The value is emphasised, the label is not. */
  | { kind: 'metric'; icon: IconType; value: string; label: string; title?: string }
  /** A plain fact: `Created 12 Mar 2021`. */
  | { kind: 'text'; icon?: IconType; text: string; title?: string }
  /** The entity's Okta id, rendered with an inline copy control. */
  | { kind: 'id'; value: string; copyLabel: string }
  /**
   * A status demoted out of the header's trailing badge column: a dot in the
   * status colour plus the label at secondary-text weight. A builder reserves the
   * loud {@link EntityIdentityDescriptor.badge} for `danger` only and routes every
   * calmer status through this kind, so the header's height stops depending on how
   * many statuses an entity carries.
   */
  | { kind: 'status'; variant: BadgeVariant; text: string };

/**
 * Facts that share one line, separated by a middot and wrapping together.
 * Grouping is the builder's call; the convention is one row per category —
 * identity, counts, timestamps.
 */
export type IdentityRow = IdentityFact[];

/**
 * Everything the header needs to describe one entity.
 *
 * `name`, `badge` and `link` are consumed by the *tab*, which spreads them onto
 * `PageHeader`'s `title` / `badge` / `actions` — they live here so the builder
 * stays the single place those decisions are made. Only
 * {@link EntityIdentityDescriptor.rows} is rendered by `EntityIdentity`.
 */
export interface EntityIdentityDescriptor {
  /**
   * Stable identity of the described entity — normally its Okta id. Drives the header's
   * crossfade: a changed key means a different entity and animates, an unchanged key means
   * the same entity's data refreshed and swaps silently.
   */
  key: string;
  /** The entity's display name, for the header's `<h1>`. */
  name: string;
  /** The trailing mark beside the Okta link: group type, or user status. */
  badge?: { text: string; variant?: BadgeVariant };
  /** Rows of facts for the expanded region, in render order. Empty rows are dropped. */
  rows: IdentityRow[];
  /** Admin Console deep-link target, when the entity kind supports one. */
  link?: OktaAdminTarget;
}
