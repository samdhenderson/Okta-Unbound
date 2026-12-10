/**
 * @module sidepanel/components/shared/identityDescriptor
 * @description The descriptor a tab hands the header to describe the entity you are browsing.
 *
 * @remarks
 * - {@link sidepanel/components/shared/PageHeader.PageHeader} renders its summary from this
 *   descriptor and does not know what a group or a user is. A pure function per entity kind
 *   turns the entity into this plain data, and one shared renderer
 *   ({@link sidepanel/components/shared/HeaderSummary.HeaderSummary}) turns the data into
 *   markup. Adding an entity kind is one new pure function plus a unit test.
 * - A builder omits a fact it cannot answer yet rather than emitting a zero (a group's
 *   `usedInRuleCount` arrives only with the rules payload).
 * - Timestamps are not summary facts: they live in each rung's body.
 * - A descriptor carries no `oktaOrigin` and no resolved URL. The panel's chrome builds the
 *   Admin Console link from {@link EntityIdentityDescriptor.link} itself.
 *
 * @see docs/page-shell.md
 */
import type { OktaAdminTarget } from '../../../shared/utils/oktaUrl';
import type { BadgeVariant } from './Badge';

/** The lead's dot-marked word: a status (`Password expired`) or a kind (`Okta group`). */
export interface SummaryMark {
  /** The dot's colour. A `danger` mark also sets its word in the danger ink. */
  tone: BadgeVariant;
  text: string;
}

/** One counted fact: `1,284 members`. Its value is emphasised, its label is not. */
export interface SummaryCount {
  /** The number, already formatted (`1,284`). */
  value: string;
  /** What is counted, agreeing in number with the value (`member`, `members`). */
  label: string;
}

/** The one line an admin must notice about the entity. */
export interface SummaryNotice {
  /** `neutral` states a fact quietly; the others colour it. */
  tone: 'neutral' | 'info' | 'warning' | 'danger';
  text: string;
}

/**
 * What the header says about an entity. Nothing in it is ever cut short: every part wraps.
 *
 * - `lead`: the mark, then the words that say what kind of thing it is (`SAML 2.0`,
 *   `Priority 1`) or, for a user, when they last signed in.
 * - `counts`: at most four, in the builder's order. An unread count is left out.
 * - `notice`: optional, for something an admin must act on or know before acting.
 */
export interface EntitySummary {
  lead: { mark?: SummaryMark; traits: string[] };
  counts: SummaryCount[];
  notice?: SummaryNotice;
}

/**
 * Everything the header needs to describe one entity.
 *
 * `name`, `id` and `link` are published to the panel's address bar, which names the
 * entity, offers its id to copy and its Admin Console actions. They live here so the
 * builder stays the single place those decisions are made. Only
 * {@link EntityIdentityDescriptor.summary} is drawn by the header.
 */
export interface EntityIdentityDescriptor {
  /**
   * Stable identity of the described entity, normally its Okta id. Drives the header's
   * crossfade: a changed key means a different entity and animates, an unchanged key means
   * the same entity's data refreshed and swaps silently.
   */
  key: string;
  /** The entity's display name, for the address bar and the header's `<h1>`. */
  name: string;
  /** The entity's Okta id, for the address bar. Absent for an entity Okta has not created. */
  id?: string;
  summary: EntitySummary;
  /** Admin Console deep-link target, when the entity kind supports one. */
  link?: OktaAdminTarget;
}

/**
 * A counted fact, its label agreeing in number.
 *
 * @param n - The count.
 * @param singular - The label for one.
 * @param plural - The label for any other number; defaults to `singular` plus `s`.
 * @returns The count, its value grouped with thousands separators.
 */
export function summaryCount(n: number, singular: string, plural = `${singular}s`): SummaryCount {
  return { value: n.toLocaleString(), label: n === 1 ? singular : plural };
}

/**
 * Whether a summary has nothing to say, so the header draws no region for it.
 *
 * @param summary - The summary to test.
 * @returns `true` when it has no mark, trait, count or notice.
 */
export function isSummaryEmpty(summary: EntitySummary): boolean {
  return (
    !summary.lead.mark &&
    summary.lead.traits.length === 0 &&
    summary.counts.length === 0 &&
    !summary.notice
  );
}
