/**
 * @module sidepanel/hooks/useEntityHandoff
 * @description The offer to bring what the live Okta tab is showing into the panel.
 *
 * @remarks
 * - It offers and never navigates. Nothing here fetches, selects or switches tabs on its own,
 *   so admin navigation cannot hijack the panel.
 * - Dismissal is per entity. Declining hides the offer for that entity alone, and a different
 *   entity brings it back.
 * - The dismissal is React state holding one Okta id for the session, never `chrome.storage`,
 *   because a durable record of which people an admin looked at and declined has no business
 *   in plaintext storage.
 * - Nothing here logs.
 *
 * @see docs/page-shell.md
 */
import { useCallback, useState } from 'react';
import type { OktaPageContext, PageType } from './useOktaPageContext';
import type { JumpKind } from './useJumpResolver';

/** The entity the live Okta tab is on, when the panel could open it. */
export interface HandoffOffer {
  /** Which kind, for the glyph and the destination label. */
  kind: JumpKind;
  /** The Okta id the offer would open. */
  id: string;
  /** Display name, as the live page reported it. */
  name: string;
}

/**
 * Narrow a detected page type to a navigable entity kind. `'admin'` and
 * `'unknown'` are real `PageType`s with no entity behind them, and `'rule'` is a
 * real `JumpKind` no page detection produces.
 *
 * @returns The navigable kind, or `null` for a page with no entity.
 */
function handoffKindOf(pageType: PageType): JumpKind | null {
  return pageType === 'admin' || pageType === 'unknown' ? null : pageType;
}

/**
 * The entity the live page is showing, whichever kind it is.
 *
 * Only from a probe that landed: a dead content script means the live page is
 * unknown, which is not the same statement as "it has nothing on it".
 */
function liveEntityOf(page: OktaPageContext): HandoffOffer | null {
  if (page.connectionStatus !== 'connected') return null;
  const kind = handoffKindOf(page.pageType);
  if (kind === null) return null;

  switch (kind) {
    case 'group':
      return page.groupInfo
        ? { kind, id: page.groupInfo.groupId, name: page.groupInfo.groupName }
        : null;
    case 'user':
      return page.userInfo
        ? { kind, id: page.userInfo.userId, name: page.userInfo.userName }
        : null;
    case 'app':
      return page.appInfo ? { kind, id: page.appInfo.appId, name: page.appInfo.appName } : null;
    case 'policy':
      // `policyName` is nullable, and an offer labelled with an id the reader
      // cannot recognise is withheld instead.
      return page.policyInfo?.policyName
        ? { kind, id: page.policyInfo.policyId, name: page.policyInfo.policyName }
        : null;
    // `rule` is unreachable: no page detection produces it. Handled so widening
    // `JumpKind` is a compile error here rather than a silently absent offer.
    default:
      return null;
  }
}

/** Options for {@link useEntityHandoff}. */
export interface UseEntityHandoffOptions {
  /** The panel's one page-context engine result. */
  page: OktaPageContext;
  /**
   * Whether the panel can currently open that kind at all: `EntityLink`'s
   * `canNavigateTo` in prop form.
   */
  canNavigateTo: (kind: JumpKind) => boolean;
  /** Open the entity on its own tab. Fired only from an explicit press. */
  navigateTo: (kind: JumpKind, id: string) => void;
}

/** Return shape of {@link useEntityHandoff}. */
export interface UseEntityHandoffReturn {
  /** The offer to render, or `null` when there is nothing to hand over. */
  offer: HandoffOffer | null;
  /** Take the offer: open the entity here. */
  accept: () => void;
  /** Decline it, for this entity only. */
  dismiss: () => void;
}

/**
 * Resolve whether to offer the live Okta tab's entity, and what accepting means.
 */
export function useEntityHandoff({
  page,
  canNavigateTo,
  navigateTo,
}: UseEntityHandoffOptions): UseEntityHandoffReturn {
  // One id: the entity whose offer has already been answered, either way. A
  // different id is a different question, so the offer returns on its own.
  const [handledId, setHandledId] = useState<string | null>(null);

  const live = liveEntityOf(page);
  const offer = live !== null && live.id !== handledId && canNavigateTo(live.kind) ? live : null;

  const accept = useCallback(() => {
    if (offer === null) return;
    setHandledId(offer.id);
    navigateTo(offer.kind, offer.id);
  }, [offer, navigateTo]);

  const dismiss = useCallback(() => {
    if (offer === null) return;
    setHandledId(offer.id);
  }, [offer]);

  return { offer, accept, dismiss };
}
