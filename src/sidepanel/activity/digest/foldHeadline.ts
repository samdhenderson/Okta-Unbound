/**
 * @module sidepanel/activity/digest/foldHeadline
 * @description What a fold says about itself: its headline, its lead event, its subtitle and the
 * facts a row or sheet needs. It is pure and decides from outcome class, tier and event type,
 * never from a string written for a human.
 *
 * @remarks
 * - First match wins: the newest refused event of a tier-1 type; the newest tier-1 event; a count
 *   of the most-refused type; a count of the type holding a strict majority of the landed events;
 *   else "N changes in one request" (or import job).
 * - A count is the events read, never a job's size, and a fold never says one event caused
 *   another: it names what the events share.
 *
 * @see docs/activity.md
 */
import type { ActivityEntry, ActivityItem, StoryBasis } from '../activityItems';
import { actorKey } from '../activityItems';
import {
  countSentence,
  type ActivityViewpoint,
  type DistinctTargets,
  type EntityRef,
  type Sentence,
} from '../activitySentences';
import type { EventTier } from '../eventTiers';

/** A fold of several events. */
export type StoryEntry = Extract<ActivityEntry, { type: 'story' }>;

/** Which step of the rule produced the headline. */
export type FoldLead = 'refused-tier1' | 'tier1' | 'refused-count' | 'landed-count' | 'mixed';

/** A fold's headline and the event the sheet opens on. */
export interface FoldHeadline {
  sentence: Sentence;
  lead: FoldLead;
  /** The event the headline is about; the sheet opens on it. */
  leadItem: ActivityItem;
  /** A landed tier-1 event leads: the row wears the Notable bar. */
  notable: boolean;
  /** How many refused events the headline itself states. */
  refusedStated: number;
  /** The headline's own count is the whole fold's events, so the subtitle need not say it. */
  countsAll: boolean;
}

/** The headline states a refusal, as opposed to a refusal elsewhere in the fold. */
export const headlineRefused = (headline: FoldHeadline): boolean =>
  headline.lead === 'refused-tier1' || headline.lead === 'refused-count';

/** What a fold shares, in words. */
export const STORY_BASIS_LABEL: Record<StoryBasis, string> = {
  request: 'Same request',
  import: 'Same import job',
  rule: 'Same rule, same day',
  sync: 'Okta, same day',
  repeat: 'Repeated, same day',
};

/** Where a mixed fold's events sit, per basis. */
const MIXED_IN: Record<StoryBasis, string> = {
  request: 'one request',
  import: 'one import job',
  rule: 'one rule on one day',
  sync: 'one day',
  repeat: 'one day',
};

const isRefused = (item: ActivityItem) => item.outcomeClass === 'refused';

const countText = (n: number, one: string, many: string) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Items grouped by event type, in order of first appearance (newest first). */
function byType(items: readonly ActivityItem[]): ActivityItem[][] {
  const groups = new Map<string, ActivityItem[]>();
  for (const item of items) {
    const group = groups.get(item.eventType);
    if (group) group.push(item);
    else groups.set(item.eventType, [item]);
  }
  return [...groups.values()];
}

/** The group and app entities a sentence names. */
function namedEntities(sentence: Sentence): EntityRef[] {
  return sentence.filter(
    (part): part is EntityRef =>
      typeof part !== 'string' && (part.type === 'group' || part.type === 'app'),
  );
}

/** How many different people, groups and apps the events name as targets. */
function distinctTargets(items: readonly ActivityItem[]): DistinctTargets {
  const seen = {
    User: new Set<string>(),
    UserGroup: new Set<string>(),
    AppInstance: new Set<string>(),
  };
  for (const item of items) {
    for (const target of item.event.target ?? []) {
      if (target.type && target.type in seen && target.id)
        seen[target.type as keyof typeof seen].add(target.id);
    }
  }
  return { people: seen.User.size, groups: seen.UserGroup.size, apps: seen.AppInstance.size };
}

/**
 * State a count of one type's events. When the sentence names a group or app, only the events
 * that share it are counted, so the sentence never names an entity some of its events did not touch.
 *
 * @param bucket - Events of one type and class, newest first.
 */
function statedCount(
  bucket: readonly ActivityItem[],
  outcome: 'refused' | 'landed',
  viewpoint: ActivityViewpoint,
): { sentence: Sentence; leadItem: ActivityItem; counted: number } {
  const sample = bucket[0];
  const all = countSentence(sample, bucket.length, outcome, viewpoint, distinctTargets(bucket));
  const named = namedEntities(all);
  if (named.length === 0) return { sentence: all, leadItem: sample, counted: bucket.length };
  const sharing = bucket.filter((item) =>
    named.every((ref) =>
      ref.id === null
        ? item.id === sample.id
        : item.event.target?.some((target) => target.id === ref.id),
    ),
  );
  return {
    sentence: countSentence(sample, sharing.length, outcome, viewpoint, distinctTargets(sharing)),
    leadItem: sample,
    counted: sharing.length,
  };
}

/**
 * A fold's headline, by the first rule that matches.
 *
 * @param story - A fold.
 * @param viewpoint - Whose page the headline is written for.
 */
export function foldHeadline(story: StoryEntry, viewpoint: ActivityViewpoint): FoldHeadline {
  const { items } = story;
  const more = items.length > 1 ? `, and ${(items.length - 1).toLocaleString()} more` : '';

  const refusedTier1 = items.find((item) => isRefused(item) && item.typeTier === 1);
  if (refusedTier1) {
    return {
      sentence: [...(refusedTier1.attempt ?? refusedTier1.sentence), more],
      lead: 'refused-tier1',
      leadItem: refusedTier1,
      notable: false,
      refusedStated: 1,
      countsAll: false,
    };
  }
  const tier1 = items.find((item) => item.typeTier === 1);
  if (tier1) {
    return {
      sentence: [...tier1.sentence, more],
      lead: 'tier1',
      leadItem: tier1,
      notable: true,
      refusedStated: 0,
      countsAll: false,
    };
  }

  const refused = byType(items.filter(isRefused));
  if (refused.length > 0) {
    // The most refused type; a tie goes to the type whose newest event is newest.
    const top = refused.reduce((best, bucket) => (bucket.length > best.length ? bucket : best));
    const { sentence, leadItem, counted } = statedCount(top, 'refused', viewpoint);
    return {
      sentence,
      lead: 'refused-count',
      leadItem,
      notable: false,
      refusedStated: counted,
      countsAll: counted === items.length,
    };
  }

  const n = items.length;
  if (story.basis === 'sync') {
    return {
      sentence: [`Profile updated by Okta ${n.toLocaleString()} times`],
      lead: 'landed-count',
      leadItem: items[0],
      notable: false,
      refusedStated: 0,
      countsAll: true,
    };
  }
  // An event with no outcome is not counted as landed.
  const landed = items.filter((item) => item.outcomeClass === 'landed');
  const dominant = byType(landed).find((bucket) => bucket.length * 2 > landed.length);
  if (dominant) {
    const { sentence, leadItem, counted } = statedCount(dominant, 'landed', viewpoint);
    return {
      sentence,
      lead: 'landed-count',
      leadItem,
      notable: false,
      refusedStated: 0,
      countsAll: counted === items.length,
    };
  }
  return {
    sentence: [`${countText(n, 'change', 'changes')} in ${MIXED_IN[story.basis]}`],
    lead: 'mixed',
    leadItem: items[0],
    notable: false,
    refusedStated: 0,
    countsAll: true,
  };
}

/** What a fold's row and sheet show beside the headline. */
export interface FoldSummary {
  headline: FoldHeadline;
  basisLabel: string;
  /** Events in the fold, never a job's size. */
  eventsRead: number;
  /** Events Okta refused. */
  refused: number;
  /** Okta's reason when every refused event gives the same one; else `null`. */
  sharedReason: string | null;
  /** Every event has the same actor, so the actor can join the subtitle. */
  sharedActor: boolean;
  /** Refused events first, then the rest, each newest first. */
  members: readonly ActivityItem[];
  /** The lowest tier number (the most important) among the events. */
  minTier: EventTier;
}

/**
 * Summarise a fold.
 *
 * @param story - A fold.
 * @param viewpoint - Whose page the headline is written for.
 */
export function foldSummary(story: StoryEntry, viewpoint: ActivityViewpoint): FoldSummary {
  const { items } = story;
  const refused = items.filter(isRefused);
  const reasons = new Set(refused.map((item) => item.outcomeReason));
  const [reason] = reasons;
  const key = actorKey(items[0]);
  return {
    headline: foldHeadline(story, viewpoint),
    basisLabel: STORY_BASIS_LABEL[story.basis],
    eventsRead: items.length,
    refused: refused.length,
    sharedReason: reasons.size === 1 && reason ? reason : null,
    sharedActor: items.every((item) => actorKey(item) === key),
    members: [...refused, ...items.filter((item) => !isRefused(item))],
    minTier: Math.min(...items.map((item) => item.tier)) as EventTier,
  };
}

/** One piece of a fold's second line. A name or a reason may be long, so a row may cut those. */
export interface SubtitlePart {
  text: string;
  kind: 'basis' | 'actor' | 'count' | 'refused' | 'reason';
}

/**
 * The fold's second line in pieces: what it shares, who did it, how many events were read
 * (unless the headline's count is that), how many more were refused than the headline states,
 * and why.
 *
 * @param summary - A fold's summary.
 * @param actorName - The shared actor's name, when the row prints it in the line.
 */
export function foldSubtitleParts(summary: FoldSummary, actorName?: string): SubtitlePart[] {
  const parts: SubtitlePart[] = [{ text: summary.basisLabel, kind: 'basis' }];
  if (summary.sharedActor && actorName) parts.push({ text: actorName, kind: 'actor' });
  const { headline } = summary;
  if (!headline.countsAll) {
    parts.push({ text: `${countText(summary.eventsRead, 'event', 'events')} read`, kind: 'count' });
  }
  const others = summary.refused - headline.refusedStated;
  if (others > 0) {
    const more = headlineRefused(headline) ? ' more' : '';
    parts.push({ text: `${others.toLocaleString()}${more} refused`, kind: 'refused' });
  }
  if (summary.sharedReason) parts.push({ text: `Reason: ${summary.sharedReason}`, kind: 'reason' });
  return parts;
}

/** {@link foldSubtitleParts} as one string, for an accessible name. */
export function foldSubtitle(summary: FoldSummary, actorName?: string): string {
  return foldSubtitleParts(summary, actorName)
    .map((part) => part.text)
    .join(' · ');
}
