/**
 * @module sidepanel/ask/suggest
 * @description What a slot's picker offers before the reader types: the open
 * page, then pins, then recents.
 *
 * **Suggestions, never fills.** Nothing here writes a slot; the reader taps one
 * or types. A suggestion is only ever an entity the reader has already been on
 * or chose to keep.
 */
import type { EntityKind, EntityRef } from './slots';

/** Where a suggestion came from — the picker labels its tokens by it. */
export type SuggestionSource = 'page' | 'pin' | 'recent';

/** One suggested entity. */
export interface Suggestion {
  /** The entity. */
  ref: EntityRef;
  /** Where it came from. */
  source: SuggestionSource;
}

/** A remembered entity of any kind the working set holds — rules included, and filtered out here. */
interface Remembered {
  kind: string;
  id: string;
  name: string;
}

/** The places a suggestion can come from. */
export interface SuggestionSources {
  /** The entity the live Okta tab is on, if any. */
  page: EntityRef | null;
  /** Pinned entities, in pin order. */
  pinned: readonly Remembered[];
  /** Recently opened entities, most recent first. */
  recent: readonly Remembered[];
}

/**
 * Suggestions for one slot.
 *
 * @param kind - The slot's entity kind.
 * @param sources - Page, pins and recents.
 * @param exclude - Entities already in another slot of the sentence, so `u2`
 * never offers the person already in `u1`.
 * @returns Page first, then pins, then recents; each entity once, under the
 * first source that offered it.
 */
export function suggestionsFor(
  kind: EntityKind,
  sources: SuggestionSources,
  exclude: readonly EntityRef[] = [],
): Suggestion[] {
  const seen = new Set(exclude.map((ref) => `${ref.kind}:${ref.id}`));
  const out: Suggestion[] = [];
  const offer = (item: Remembered | null, source: SuggestionSource) => {
    if (!item || item.kind !== kind) return;
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ ref: { kind, id: item.id, name: item.name }, source });
  };
  offer(sources.page, 'page');
  for (const item of sources.pinned) offer(item, 'pin');
  for (const item of sources.recent) offer(item, 'recent');
  return out;
}
