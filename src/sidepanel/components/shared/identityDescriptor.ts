/**
 * @module sidepanel/components/shared/identityDescriptor
 * @description The descriptor a tab hands the header to describe the entity you are browsing.
 *
 * {@link sidepanel/components/shared/PageHeader.PageHeader} renders its facts row
 * from this descriptor and must not learn what a group or a user is, nor should
 * each tab hand-roll that interior. The descriptor is the seam: a
 * **pure function** per entity kind turns the entity into this plain data, and
 * one shared renderer
 * ({@link sidepanel/components/shared/EntityIdentity.EntityIdentity}) turns the
 * data into markup. Adding an entity kind is one new pure function plus a unit
 * test, with no edit to anything shared.
 *
 * A builder **omits** a fact it cannot answer yet rather than emitting a zero —
 * a group's `usedInRuleCount` arrives only with the rules payload — and an empty
 * row is dropped, so the region shrinks to what is known. It carries no
 * `oktaOrigin` and no resolved URL: the panel's chrome builds the Admin Console
 * link from {@link EntityIdentityDescriptor.link} itself, which is what keeps
 * builders pure. The `id` fact is published to the address bar, not drawn in
 * the facts row.
 */
import type { IconType } from '../shared/Icon';
import type { OktaAdminTarget } from '../../../shared/utils/oktaUrl';
import type { BadgeVariant } from './Badge';

/** One fact in the header's expanded region. */
export type IdentityFact =
  /** A counted fact: `1,284 members`. The value is emphasised, the label is not. */
  | { kind: 'metric'; icon: IconType; value: string; label: string; title?: string }
  /**
   * A plain fact. With a `label` it is a labelled value (`Created` / `12 Mar 2021`),
   * which is how the header's facts row draws it; without one, `text` is the whole
   * statement.
   */
  | { kind: 'text'; icon?: IconType; label?: string; text: string; title?: string }
  /** The entity's Okta id, rendered with an inline copy control. */
  | { kind: 'id'; value: string; copyLabel: string }
  /**
   * A status demoted out of the header's trailing badge column: a dot in the
   * status colour plus the label at secondary-text weight. A builder reserves the
   * loud {@link EntityIdentityDescriptor.badge} for `danger` only and routes every
   * calmer status through this kind, so the header's height stops depending on how
   * many statuses an entity carries.
   */
  | {
      kind: 'status';
      variant: BadgeVariant;
      text: string;
      /** What the status is of — `Type` for a group, `Status` for a user or rule. */
      label?: string;
    };

/**
 * Facts that share one line, separated by a middot and wrapping together.
 * Grouping is the builder's call; the convention is one row per category —
 * identity, counts, timestamps.
 */
export type IdentityRow = IdentityFact[];

/**
 * Everything the header needs to describe one entity.
 *
 * `name` and `link` are published to the panel's address bar, which names the
 * entity and offers its Admin Console actions — they live here so the builder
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
  /** The entity's display name, for the address bar and the header's `<h1>`. */
  name: string;
  /**
   * A loud mark for a `danger` status, read by the Home pinned card only. The
   * detail builders state every status as a labelled `status` fact instead: the
   * page header renders facts, never a badge.
   */
  badge?: { text: string; variant?: BadgeVariant };
  /** Rows of facts for the expanded region, in render order. Empty rows are dropped. */
  rows: IdentityRow[];
  /** Admin Console deep-link target, when the entity kind supports one. */
  link?: OktaAdminTarget;
}
