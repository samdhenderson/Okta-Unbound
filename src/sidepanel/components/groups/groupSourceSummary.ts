/**
 * @module sidepanel/components/groups/groupSourceSummary
 * @description Pure derivation of everything a compact group row renders.
 *
 * {@link GroupListItem} is a dense row rendered a few hundred times, so every
 * decision it makes is computed here rather than inline in JSX. Pure and
 * I/O-free — it never fetches, and cannot, which is the structural guarantee
 * that the list does not trigger a paginated member read per row.
 *
 * Three honesty rules are encoded here rather than left to the caller: "Fed by N
 * rules" (rules that assign *into* the group) and "Used in N rules" (rules that
 * reference it in a condition) stay distinct facts; an `undefined`
 * `usedInRuleCount` is *unknown*, so the fact is omitted rather than shown as 0;
 * and the meter claims only what is already in the session cache.
 */

import type { GroupSummary, GroupType } from '../../../shared/types';
import type { MemberSourceBreakdown } from '../../../shared/membership/groupSource';
import {
  toMemberSourceBuckets,
  toMemberSourceSegments,
  type MemberSourceBucket,
} from './memberSourceBuckets';
import { pluralNoun } from '../../../shared/utils/plural';
import { groupTypeWord } from './groupIdentity';

/**
 * How many rules the compact row meter names before the tail aggregates into
 * `Other rules`. The row's bar is 56px wide, where a fourth sliver would be
 * indistinguishable from a rendering artifact; the detail view's full-width
 * meter gets the chart ramp's six stops instead.
 */
export const COMPACT_RULE_SEGMENTS = 3;

/** A short badge with its Odyssey token classes. */
export interface GroupTypeBadge {
  /** Badge text: the type's one word (`Okta` / `App` / `Built-in`), from `groupTypeWord`. */
  label: string;
  /** Background/text/border token classes for the badge. */
  className: string;
}

/** Per-type badge presentation, keyed by Okta's group type. */
const TYPE_BADGES: Record<GroupType, GroupTypeBadge> = {
  OKTA_GROUP: {
    label: groupTypeWord('OKTA_GROUP'),
    className: 'bg-primary-light text-primary-text border-primary-highlight',
  },
  APP_GROUP: {
    label: groupTypeWord('APP_GROUP'),
    className: 'bg-warning-light text-warning-text border-warning-light',
  },
  BUILT_IN: {
    label: groupTypeWord('BUILT_IN'),
    className: 'bg-neutral-50 text-neutral-700 border-neutral-200',
  },
};

/** Fallback for a group whose `type` is outside the known union. */
const UNKNOWN_TYPE_BADGE = TYPE_BADGES.BUILT_IN;

/** The line rendered directly under the group name. */
export interface GroupIdentityLine {
  /** `description` when the group has one, otherwise its Okta id. */
  text: string;
  /** Which of the two the `text` is, so the row can style the id as mono. */
  kind: 'description' | 'id';
  /** Tooltip, spelling out the fallback when there is no description. */
  title: string;
}

/** One compact, exact fact rendered in the row's signal line. */
export interface GroupRowFact {
  /** Stable React key. */
  key: 'fedBy' | 'usedIn' | 'push';
  /** Short visible label ("Fed by 2 rules"). */
  label: string;
  /** Tooltip that spells out what the number actually means. */
  title: string;
}

/** What the row is allowed to say about where the members came from. */
export type MemberSourceState =
  /** The group is empty, so there is nothing to attribute. */
  | { kind: 'no-members'; summary: string; title: string }
  /**
   * No breakdown has been computed for this group in this session. The row shows
   * this — it never fetches one, because computing it costs `ceil(N/200)`
   * paginated member requests per group.
   */
  | { kind: 'unknown'; summary: string; title: string }
  /**
   * A breakdown is available. `segments` are the non-empty, mutually exclusive
   * display buckets for the bar — up to {@link COMPACT_RULE_SEGMENTS} per-rule
   * segments, then the aggregated tail and the coarse buckets — while `summary`
   * is the coarser text that fits on the row's one line.
   */
  | { kind: 'computed'; segments: MemberSourceBucket[]; summary: string; title: string };

/** Everything {@link GroupListItem} renders, derived once per group/breakdown pair. */
export interface GroupRowModel {
  /** Okta group-type badge. */
  typeBadge: GroupTypeBadge;
  /** Source application name for an `APP_GROUP`, else `null`. */
  sourceApp: string | null;
  /** The line under the name: description, or the id when there is none. */
  identity: GroupIdentityLine;
  /**
   * Exact member count — free from Okta's `?expand=stats`, never a fetch. `null`
   * when the response carried no stats: the row then prints no count at all.
   */
  memberCount: number | null;
  /** `member` / `members`, pluralized for {@link GroupRowModel.memberCount}. */
  memberNoun: string;
  /** Rule and push facts, in render order. Empty when the group has neither. */
  facts: GroupRowFact[];
  /** The member-source meter's state. */
  source: MemberSourceState;
}

/**
 * The badge for an Okta group type.
 *
 * @returns Its label plus token classes; falls back to the built-in badge for an
 *   unrecognized type rather than rendering nothing.
 */
export function groupTypeBadge(type: GroupType): GroupTypeBadge {
  return TYPE_BADGES[type] ?? UNKNOWN_TYPE_BADGE;
}

/**
 * The identity line under the group name. Okta descriptions are user-authored
 * and frequently blank, so a blank one falls back to the group id rather than
 * leaving a hole that makes row heights uneven.
 */
export function groupIdentityLine(group: GroupSummary): GroupIdentityLine {
  const description = group.description?.trim();
  if (description) return { text: description, kind: 'description', title: description };
  return { text: group.id, kind: 'id', title: `Group id ${group.id} — no description set` };
}

/**
 * The exact, free facts about a group's rule and push relationships.
 *
 * @returns Zero to three facts. "Fed by" and "Used in" are never merged, and
 *   `usedInRuleCount: undefined` (rules not loaded yet) yields no fact at all.
 */
export function groupRowFacts(group: GroupSummary): GroupRowFact[] {
  const facts: GroupRowFact[] = [];

  if (group.ruleCount > 0) {
    facts.push({
      key: 'fedBy',
      label: `Fed by ${group.ruleCount} ${pluralNoun(group.ruleCount, 'rule')}`,
      title: `${group.ruleCount} ${pluralNoun(group.ruleCount, 'group rule')} ${pluralNoun(group.ruleCount, { one: 'assigns', other: 'assign' })} users into this group`,
    });
  }

  const usedIn = group.usedInRuleCount;
  if (usedIn !== undefined && usedIn > 0) {
    facts.push({
      key: 'usedIn',
      label: `Used in ${usedIn} ${pluralNoun(usedIn, 'rule')}`,
      title:
        `This group's id appears in the condition of ${usedIn} ${pluralNoun(usedIn, 'rule')} — ` +
        'those rules test membership here, they do not assign it. ' +
        'Rules that reference the group by name are not counted.',
    });
  }

  const apps = [...new Set((group.pushMappings ?? []).map((m) => m.appName || m.appId))];
  if (apps.length > 0) {
    facts.push({
      key: 'push',
      label: `Pushed to ${apps.length} ${pluralNoun(apps.length, 'app')}`,
      title: `Pushed to: ${apps.join(', ')}`,
    });
  }

  return facts;
}

/**
 * What the row may claim about the group's member sources.
 *
 * The bar and the text carry different resolutions: the bar draws up to
 * {@link COMPACT_RULE_SEGMENTS} per-rule segments, while the one-line summary
 * collapses to the coarse `Rule-managed / Manual / Indeterminate` triple, since
 * rule names are unbounded in length and a list row is not. Full per-segment
 * detail lives in the row's tooltip.
 *
 * @param memberCount - The exact member count, or `null` when unread. Only a read
 *   `0` yields `no-members`; an unread count never asserts the group is empty.
 * @param breakdown - An already-computed split, or `null` when none is cached.
 *   Callers must never fetch one to satisfy this argument from a list row.
 */
export function describeMemberSource(
  memberCount: number | null,
  breakdown: MemberSourceBreakdown | null,
): MemberSourceState {
  if (memberCount === 0) {
    return {
      kind: 'no-members',
      summary: 'No members',
      title: 'This group has no members, so there is nothing to attribute.',
    };
  }

  if (!breakdown) {
    return {
      kind: 'unknown',
      summary: 'Source not analyzed',
      title:
        'Where these members came from has not been analyzed. It reads every member of ' +
        'the group once, so the list never does it automatically.',
    };
  }

  const segments = toMemberSourceSegments(breakdown, {
    maxRules: COMPACT_RULE_SEGMENTS,
  }).filter((bucket) => bucket.count > 0);

  const summary = toMemberSourceBuckets(breakdown)
    .filter((bucket) => bucket.count > 0)
    .map((bucket) => `${bucket.label} ${bucket.count.toLocaleString()}`)
    .join(' · ');

  return {
    kind: 'computed',
    segments,
    summary: summary || 'No members to attribute',
    title: segments
      .map((bucket) => `${bucket.label}: ${bucket.count.toLocaleString()} — ${bucket.description}`)
      .join('\n'),
  };
}

/**
 * Derive the whole compact row model for one group.
 *
 * @param breakdown - A member-source split already present in the session cache,
 *   or `null`. Never fetched on the row's behalf.
 */
export function summarizeGroupRow(
  group: GroupSummary,
  breakdown: MemberSourceBreakdown | null,
): GroupRowModel {
  return {
    typeBadge: groupTypeBadge(group.type),
    sourceApp: group.type === 'APP_GROUP' ? (group.sourceAppName ?? null) : null,
    identity: groupIdentityLine(group),
    memberCount: group.memberCount,
    memberNoun: pluralNoun(group.memberCount ?? 0, 'member'),
    facts: groupRowFacts(group),
    source: describeMemberSource(group.memberCount, breakdown),
  };
}
