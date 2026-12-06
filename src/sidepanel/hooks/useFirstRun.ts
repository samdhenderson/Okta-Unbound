/**
 * @module sidepanel/hooks/useFirstRun
 * @description What a new reader meets, and the verbs that retire it: the panel top's intro, and
 * the invitation to the user guide that sits above Home's tasks.
 *
 * @remarks
 * - Two flags, because they end differently. The intro retires the moment it has played or been
 *   skipped. The invitation is a question put to the reader, so only their answer ("Open the
 *   user guide" or "Dismiss") retires it.
 * - Both flags are three-valued (`unknown` until the storage read lands), and neither the intro
 *   nor the invitation is shown while `unknown`.
 * - The intro's flag is kept in `greetingStore`, under the key that recorded the concierge's
 *   greeting, so a reader who has seen the show is not shown it again.
 *
 * @see docs/guide.md
 */
import { useCallback, useEffect, useState } from 'react';
import { openGuide as openGuideTab } from '../../shared/guide';
import {
  markGreetingPlayed,
  readGreetingPlayed,
  resetGreetingPlayed,
} from '../../shared/storage/greetingStore';
import {
  markWelcomeSeen,
  readWelcomeSeen,
  resetWelcomeSeen,
} from '../../shared/storage/welcomeStore';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('FirstRun');

/** Open the welcome chapter; a tab that will not open is logged, never unhandled. */
function openWelcome(): void {
  openGuideTab('welcome').catch(() => {
    // Throws: chrome.tabs.create via openGuideTab; no Okta text. Fixed string only.
    log.error('Failed to open the guide');
  });
}

/** Whether the panel top's intro is still to play. */
export type IntroState = 'unknown' | 'play' | 'played';

/** Whether the guide invitation is still on offer. */
export type InviteState = 'unknown' | 'open' | 'answered';

/** What {@link useFirstRun} returns. */
export interface FirstRun {
  /** The intro's state. */
  intro: IntroState;
  /** The guide invitation's state. */
  invite: InviteState;
  /** The intro finished or was skipped: never play it again unasked. */
  markIntroPlayed: () => void;
  /** The reader declined the invitation. */
  dismissInvite: () => void;
  /** Open the guide's welcome chapter in a new tab, answering the invitation. */
  openGuide: () => void;
  /** Open the guide's welcome chapter without touching the invitation: Home's guide link. */
  browseGuide: () => void;
  /** Play the intro and offer the invitation again: the ⌘K command. */
  replay: () => void;
}

/**
 * Read both flags once on mount and expose the verbs that change them. Each
 * verb moves local state in the same tick it starts its write; a failed write
 * is logged by its store and the local state stands.
 */
export function useFirstRun(): FirstRun {
  const [intro, setIntro] = useState<IntroState>('unknown');
  const [invite, setInvite] = useState<InviteState>('unknown');

  useEffect(() => {
    let cancelled = false;
    void Promise.all([readGreetingPlayed(), readWelcomeSeen()]).then(([played, seen]) => {
      if (cancelled) return;
      // A verb that ran before the read landed (a fast ⌘K replay) wins over it.
      setIntro((now) => (now === 'unknown' ? (played ? 'played' : 'play') : now));
      setInvite((now) => (now === 'unknown' ? (seen ? 'answered' : 'open') : now));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const markIntroPlayed = useCallback(() => {
    setIntro('played');
    void markGreetingPlayed();
  }, []);

  const dismissInvite = useCallback(() => {
    setInvite('answered');
    void markWelcomeSeen();
  }, []);

  const openGuide = useCallback(() => {
    setInvite('answered');
    void markWelcomeSeen();
    openWelcome();
  }, []);

  const replay = useCallback(() => {
    setIntro('play');
    setInvite('open');
    void resetGreetingPlayed();
    void resetWelcomeSeen();
  }, []);

  return {
    intro,
    invite,
    markIntroPlayed,
    dismissInvite,
    openGuide,
    browseGuide: openWelcome,
    replay,
  };
}
