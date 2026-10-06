/**
 * @module sidepanel/components/groups/detail/useFeedingRuleHandoff
 * @description The Group Detail rung's **Create feeding rule**: a hand-off to the
 * Rules tab's builder, on a new rule whose one target is this group.
 *
 * The seed carries the group and nothing else — the group is the page the reader is
 * on; a name and a condition are the reader's to write. The builder owns the draft,
 * the checks and the confirmed create (`createRuleVerb`).
 *
 * The rung's Rules pane may be showing the empty state that prompted the hand-off,
 * so the first time the rung is back on screen after one it reloads its feeding
 * rules — the rules half only, leaving a member walk standing (`I-032`). A rung the
 * reader never handed off from issues no read.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useEntityNavigation } from '../../../contexts/NavigationContext';

/** Options for {@link useFeedingRuleHandoff}. */
export interface UseFeedingRuleHandoffOptions {
  /** The group the new rule would feed. */
  groupId: string;
  /** Whether the rung is on screen. */
  isActive: boolean;
  /** Reload the rung's feeding rules (`useGroupSource.refreshRules`). */
  refreshRules: () => void;
}

/**
 * Wire *Create feeding rule* to the builder.
 *
 * @param options - See {@link UseFeedingRuleHandoffOptions}.
 * @returns The verb's handler, or `undefined` when this build has no builder route —
 *   the verb is then omitted rather than shipped dead.
 */
export function useFeedingRuleHandoff({
  groupId,
  isActive,
  refreshRules,
}: UseFeedingRuleHandoffOptions): (() => void) | undefined {
  const nav = useEntityNavigation();
  // `handed` once pressed, `away` once the rung has been hidden since; the return
  // after that is the one that reloads.
  const handoff = useRef<'idle' | 'handed' | 'away'>('idle');
  const { navigateTo } = nav;

  const handOff = useCallback(() => {
    handoff.current = 'handed';
    navigateTo({ type: 'rule', draft: { groupId } });
  }, [navigateTo, groupId]);

  useEffect(() => {
    if (!isActive) {
      if (handoff.current === 'handed') handoff.current = 'away';
      return;
    }
    if (handoff.current !== 'away') return;
    handoff.current = 'idle';
    refreshRules();
  }, [isActive, refreshRules]);

  return nav.canDraftRule() ? handOff : undefined;
}
