/**
 * @module sidepanel/components/rules/useRuleArrival
 * @description Lands a link's destination on the rule rung it opened: **Check user** run
 * for the named user, **Edit groups** open, or **Preview impact** started. Each is the
 * rung's own verb, pressed for the reader.
 *
 * @remarks
 * - A verb lands only where the rung would offer it: no Check user without a tab, no Edit
 *   groups where the card withholds it (a Broken rule, or no tab), no Preview impact on a
 *   rule with no target groups. Withheld, the rule simply opens.
 * - Either way the destination is spent once. It is a one-shot, so the host clears it and a
 *   later link can ask again.
 * - Nothing here writes: Edit groups only opens the editor, and its save stays behind the
 *   run's own confirm.
 */
import { useEffect, useRef } from 'react';
import type { RuleDestination } from '../../contexts/NavigationContext';

/** One verb a link asks the rule rung to open on arrival. */
export type RuleArrival = NonNullable<RuleDestination['open']>;

/** Options for {@link useRuleArrival}. */
export interface UseRuleArrivalOptions {
  /** The destination waiting for this rung, or `null` when none is. */
  arrival: RuleArrival | null | undefined;
  /** Whether the tab is on screen. A destination waits for it: every verb may fetch. */
  isActive: boolean;
  /** Check a user by id, as the picker would. `undefined` where the verb is omitted. */
  checkUser: ((userId: string) => void) | undefined;
  /** Whether the card offers **Edit groups**. */
  canEdit: boolean;
  /** Enter the target-groups editor's edit mode. */
  beginEdit: () => void;
  /** Start the impact preview. `undefined` where the strip omits it (no target groups). */
  previewImpact: (() => void) | undefined;
  /** Called once the destination has landed or been withheld, so the host drops it. */
  onSpent: (() => void) | undefined;
}

/**
 * Land a pending destination on the rung once the tab is on screen, then spend it.
 *
 * @param options - See {@link UseRuleArrivalOptions}.
 */
export function useRuleArrival({
  arrival,
  isActive,
  checkUser,
  canEdit,
  beginEdit,
  previewImpact,
  onSpent,
}: UseRuleArrivalOptions): void {
  // The destination last landed, by identity: an effect re-run before the host has
  // cleared it (StrictMode's double mount, a callback's fresh identity) must not
  // press the verb twice. A new link hands a new object, so it lands again.
  const landedRef = useRef<RuleArrival | null>(null);

  useEffect(() => {
    if (!arrival || !isActive || landedRef.current === arrival) return;
    landedRef.current = arrival;
    switch (arrival.verb) {
      case 'check-user':
        checkUser?.(arrival.userId);
        break;
      case 'edit-targets':
        if (canEdit) beginEdit();
        break;
      case 'preview-impact':
        previewImpact?.();
        break;
    }
    onSpent?.();
  }, [arrival, isActive, checkUser, canEdit, beginEdit, previewImpact, onSpent]);
}
