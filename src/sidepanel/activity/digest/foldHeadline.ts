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
  type EntityRef,
  type Sentence,
} from '../activitySentences';
import type { EventTier } from '../eventTiers';
import { didNotLand } from '../outcome';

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
}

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
): { sentence: Sentence; leadItem: ActivityItem } {
  const sample = bucket[0];
  const named = namedEntities(countSentence(sample, bucket.length, outcome, viewpoint));
  if (named.length === 0) {
    return { sentence: countSentence(sample, bucket.length, outcome, viewpoint), leadItem: sample };
  }
  const sharing = bucket.filter((item) =>
    named.every((ref) =>
      ref.id === null
        ? item.id === sample.id
        : item.event.target?.some((target) => target.id === ref.id),
    ),
  );
  return { sentence: countSentence(sample, sharing.length, outcome, viewpoint), leadItem: sample };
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
    };
  }
  const tier1 = items.find((item) => item.typeTier === 1);
  if (tier1) {
    return { sentence: [...tier1.sentence, more], lead: 'tier1', leadItem: tier1, notable: true };
  }

  const refused = byType(items.filter(isRefused));
  if (refused.length > 0) {
    // The most refused type; a tie goes to the type whose newest event is newest.
    const top = refused.reduce((best, bucket) => (bucket.length > best.length ? bucket : best));
    const { sentence, leadItem } = statedCount(top, 'refused', viewpoint);
    return { sentence, lead: 'refused-count', leadItem, notable: false };
  }

  const n = items.length;
  if (story.basis === 'sync') {
    return {
      sentence: [`Profile refreshed by Okta ×${n.toLocaleString()}`],
      lead: 'landed-count',
      leadItem: items[0],
      notable: false,
    };
  }
  const landed = items.filter((item) => !didNotLand(item.outcomeClass));
  const dominant = byType(landed).find((bucket) => bucket.length * 2 > landed.length);
  if (dominant) {
    const { sentence, leadItem } = statedCount(dominant, 'landed', viewpoint);
    return { sentence, lead: 'landed-count', leadItem, notable: false };
  }
  return {
    sentence: [`${countText(n, 'change', 'changes')} in ${MIXED_IN[story.basis]}`],
    lead: 'mixed',
    leadItem: items[0],
    notable: false,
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

/**
 * The fold's second line: what it shares, who did it, how many events were read, how many were
 * refused (unless the headline already says so) and why.
 *
 * @param summary - A fold's summary.
 * @param actorName - The shared actor's name, when the row prints it in the line.
 */
export function foldSubtitle(summary: FoldSummary, actorName?: string): string {
  const parts = [summary.basisLabel];
  if (summary.sharedActor && actorName) parts.push(actorName);
  parts.push(`${countText(summary.eventsRead, 'event', 'events')} read`);
  const { lead } = summary.headline;
  if (summary.refused > 0 && lead !== 'refused-tier1' && lead !== 'refused-count') {
    parts.push(`${summary.refused.toLocaleString()} refused`);
  }
  if (summary.sharedReason) parts.push(`Reason: ${summary.sharedReason}`);
  return parts.join(' · ');
}
