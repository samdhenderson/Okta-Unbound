/**
 * @module sidepanel/components/panelTop/useLaunchpadChrome
 * @description What the launchpad holds, built from the panel's live state.
 *
 * @remarks
 * - Every verb ships only with a wired handler (`docs/claims.md`). *Open in new tab* and *Copy
 *   console link* exist only where the entity carries an Admin Console target and the org is
 *   known (a rule has none). *Pin* toggles through the working set. *Sign in to Okta* appears
 *   only after a 401.
 * - *Switch to Okta tab* is omitted: focusing a tab needs a message the background does not
 *   have. *Retry sync* is omitted too: there is no snapshot-wide retry to call.
 * - A section root has no Admin Console route the panel can build, so it carries no actions.
 * - The session line states only what the panel knows: connected, connecting, no tab,
 *   unreachable, or signed out. It carries no role and no expiry, because nothing reports one.
 *
 * @see docs/page-shell.md
 */
import { useMemo } from 'react';
import { useWorkingSet } from '../../hooks/useWorkingSet';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';
import type { UseEntityHandoffReturn } from '../../hooks/useEntityHandoff';
import { oktaAdminEntityUrl } from '../../../shared/utils/oktaUrl';
import type { PanelTopChrome } from './usePanelTopChrome';
import { panelEntityOf } from './panelTopAddress';
import { useLaunchpadSearch, type UseLaunchpadSearchResult } from './useLaunchpadSearch';
import {
  entityKeyOf,
  LAUNCHPAD_SECTIONS,
  LAUNCHPAD_SESSION_LINE,
  type LaunchpadEntity,
  type LaunchpadEntityKey,
  type LaunchpadOffer,
  type LaunchpadSection,
  type LaunchpadSessionKind,
  type LaunchpadVerb,
} from './launchpadModel';

/** The org's host for the head, or `null` without a parseable origin. */
function hostOf(origin: string | null): string | null {
  if (!origin) return null;
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

/** Options for {@link useLaunchpadChrome}. */
export interface UseLaunchpadChromeOptions {
  /** The panel top's derived state. */
  chrome: PanelTopChrome;
  /** Whether the menu is open. Gates every search request. */
  open: boolean;
  /** The search box's value. */
  query: string;
  /** The live Okta tab, or `null`. */
  targetTabId: number | null;
  /** The connected org origin, or `null`. */
  oktaOrigin: string | null;
  /** The live Okta tab's entity offer. */
  handoff: UseEntityHandoffReturn;
  /** Reload the Okta tab. The Sign in verb. */
  onReconnect: () => void;
  /** Open the user guide. */
  onOpenGuide: () => void;
  /** Replay the first-run intro and offer the guide invitation again. */
  onReplayWelcome: () => void;
}

/** What {@link useLaunchpadChrome} returns. */
export interface LaunchpadChrome {
  /** The org's host for the head, or `null` without an Okta tab. */
  org: string | null;
  /** Which session the head describes. Picks its ink. */
  sessionKind: LaunchpadSessionKind;
  /** The head's session line. */
  sessionLine: string;
  /** **Go to**: every section, Selection included. */
  sections: ReadonlyArray<LaunchpadSection>;
  /** Eyebrow over the actions: the entity's name, or the section at its root. */
  actionsLabel: string;
  /** Entity actions, each wired; empty at a section root. */
  actions: ReadonlyArray<LaunchpadVerb>;
  /** Recently opened entities, the current one excluded. */
  recents: ReadonlyArray<LaunchpadEntity>;
  /** Panel commands: the guide and the welcome. */
  commands: ReadonlyArray<LaunchpadVerb>;
  /** The Okta tab's entity while an offer stands; `null` otherwise. */
  offer: LaunchpadOffer | null;
  /** The entity the panel shows, for "Open now". */
  currentEntityKey: LaunchpadEntityKey | null;
  /** The live Okta tab's entity, for "On Okta tab". */
  oktaEntityKey: LaunchpadEntityKey | null;
  /** The search half: result groups, status and the open/submit verbs. */
  search: UseLaunchpadSearchResult;
}

/** Build the launchpad's contents. */
export function useLaunchpadChrome({
  chrome,
  open,
  query,
  targetTabId,
  oktaOrigin,
  handoff,
  onReconnect,
  onOpenGuide,
  onReplayWelcome,
}: UseLaunchpadChromeOptions): LaunchpadChrome {
  const workingSet = useWorkingSet(oktaOrigin);
  const { copy } = useCopyToClipboard();
  const entity = panelEntityOf(chrome.published);
  // A primitive, so the recents memo below depends on a value nothing can mutate.
  const currentEntityKey: LaunchpadEntityKey | null = entity ? `${entity.kind}:${entity.id}` : null;
  const oktaEntityKey = handoff.offer ? entityKeyOf(handoff.offer) : null;

  const commands = useMemo<LaunchpadVerb[]>(
    () => [
      { id: 'open-guide', label: 'Open the user guide', icon: 'book', run: onOpenGuide },
      { id: 'replay-welcome', label: 'Replay the welcome', icon: 'sparkles', run: onReplayWelcome },
    ],
    [onOpenGuide, onReplayWelcome],
  );

  const { recent } = workingSet;
  const recents = useMemo<LaunchpadEntity[]>(
    () =>
      recent
        .filter((ref) => entityKeyOf(ref) !== currentEntityKey)
        .map((ref) => ({ kind: ref.kind, id: ref.id, name: ref.name })),
    [recent, currentEntityKey],
  );

  const search = useLaunchpadSearch({
    enabled: open,
    query,
    recents,
    commands,
    targetTabId,
    oktaOrigin,
  });

  const actions: LaunchpadVerb[] = [];
  if (chrome.session === 'signed-out') {
    actions.push({
      id: 'sign-in',
      label: 'Sign in to Okta',
      icon: 'okta-ring',
      run: onReconnect,
      opensOkta: true,
    });
  }
  const link = chrome.published?.link;
  const url = entity && link ? oktaAdminEntityUrl(oktaOrigin, link) : null;
  if (url) {
    actions.push(
      {
        id: 'open-in-okta',
        label: 'Open in new tab',
        icon: 'okta-ring',
        run: () => window.open(url, '_blank', 'noopener,noreferrer'),
        opensOkta: true,
      },
      {
        id: 'copy-link',
        label: 'Copy console link',
        icon: 'okta-ring',
        run: () => copy(url),
        opensOkta: true,
      },
    );
  }
  if (entity) {
    const pinned = workingSet.isPinned(entity.kind, entity.id);
    actions.push({
      id: 'pin',
      label: pinned ? 'Unpin from working set' : 'Pin to working set',
      icon: 'pin',
      run: () => workingSet.togglePin({ kind: entity.kind, id: entity.id, name: entity.name }),
    });
  }

  const { kind: sessionKind, line: sessionLine } = LAUNCHPAD_SESSION_LINE[chrome.session];
  const { offer } = chrome;

  return {
    org: hostOf(oktaOrigin),
    sessionKind,
    sessionLine,
    sections: LAUNCHPAD_SECTIONS,
    actionsLabel: chrome.address.name ?? chrome.address.section,
    actions,
    recents,
    commands,
    offer:
      offer.phase !== 'none' && offer.entity
        ? { name: offer.entity.name, onShowHere: offer.showHere }
        : null,
    currentEntityKey,
    oktaEntityKey,
    search,
  };
}
