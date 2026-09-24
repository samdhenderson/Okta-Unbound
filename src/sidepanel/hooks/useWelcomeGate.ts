/**
 * @module sidepanel/hooks/useWelcomeGate
 * @description Whether the panel shows its first-run welcome, and the three verbs
 * that move it.
 *
 * The state is three-valued on purpose. Until the storage read lands the panel
 * knows nothing, and rendering either the welcome or the shell on a guess would
 * flash the wrong one for a frame on every open. `unknown` is the honest answer
 * for that window, and the shell renders nothing while it holds (`docs/claims.md`:
 * absent is not zero).
 *
 * Every write goes through {@link module:shared/storage/welcomeStore}, which
 * swallows and logs a chrome failure, so a verb here never throws. Opening the
 * guide is the one call outside that store, and it is guarded the same way.
 */
import { useCallback, useEffect, useState } from 'react';
import { openGuide as openGuideTab } from '../../shared/guide';
import {
  markWelcomeSeen,
  readWelcomeSeen,
  resetWelcomeSeen,
} from '../../shared/storage/welcomeStore';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('WelcomeGate');

/**
 * What the panel knows about the welcome. `unknown` until the storage read
 * resolves; never defaulted to either answer.
 */
export type WelcomeGateState = 'unknown' | 'unseen' | 'seen';

/** What {@link useWelcomeGate} returns. */
export interface WelcomeGate {
  /** Whether the welcome has been dismissed, or `unknown` while the read is pending. */
  state: WelcomeGateState;
  /** Record the welcome as seen and move to the shell. */
  dismiss: () => void;
  /** Forget the dismissal and show the welcome now. */
  showAgain: () => void;
  /** Open the guide's welcome chapter in a new tab, and count that as having seen the welcome. */
  openGuide: () => void;
}

/**
 * Read the welcome flag once on mount and expose the verbs that change it.
 *
 * State moves optimistically: each verb sets the local state in the same tick
 * it starts the write, so the panel never waits on storage to change what it
 * shows. A failed write is logged by the store and the local state stands.
 */
export function useWelcomeGate(): WelcomeGate {
  const [state, setState] = useState<WelcomeGateState>('unknown');

  useEffect(() => {
    let cancelled = false;
    void readWelcomeSeen().then((seen) => {
      if (cancelled) return;
      setState(seen ? 'seen' : 'unseen');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const dismiss = useCallback(() => {
    setState('seen');
    void markWelcomeSeen();
  }, []);

  const showAgain = useCallback(() => {
    setState('unseen');
    void resetWelcomeSeen();
  }, []);

  const openGuide = useCallback(() => {
    setState('seen');
    void markWelcomeSeen();
    openGuideTab('welcome').catch((error: unknown) => {
      log.error('Failed to open the guide', error);
    });
  }, []);

  return { state, dismiss, showAgain, openGuide };
}
