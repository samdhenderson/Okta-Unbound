/**
 * @module sidepanel/hooks/useConciergeEngagement
 * @description Whether the concierge's suggested questions are still on show.
 *
 * The cards are an opening offer about the page the reader has just arrived
 * on. Once the reader acts — chooses a card, or works the Ask card directly —
 * every question the cards offered is a tap away in Ask itself, so the cards
 * step aside rather than stand above the question being asked. They return
 * when the live tab moves to another page, because that page is a new offer.
 */
import { useCallback, useState } from 'react';

/** What {@link useConciergeEngagement} returns. */
export interface ConciergeEngagement {
  /** Whether the cards are on show. */
  shown: boolean;
  /** Record an act the Ask card does not see, such as pinning from a card. */
  engage: () => void;
}

/**
 * Track the reader's engagement with the page they are on.
 *
 * @param pageKey - The page entity's `kind:id`, or `null` on a page with none.
 * @param acts - How many reader acts the Ask card has seen. Only its change matters.
 */
export function useConciergeEngagement(pageKey: string | null, acts: number): ConciergeEngagement {
  // The act count when the reader arrived on this page; any act since is engagement.
  const [arrival, setArrival] = useState({ pageKey, acts });
  const [engaged, setEngaged] = useState(false);
  if (arrival.pageKey !== pageKey) {
    setArrival({ pageKey, acts });
    setEngaged(false);
  }
  const engage = useCallback(() => setEngaged(true), []);
  return { shown: !engaged && acts === arrival.acts, engage };
}
