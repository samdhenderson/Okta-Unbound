/**
 * @module sidepanel/ask/then
 * @description The follow-up questions an answer offers — "Then…" chips — and
 * the prefill shape they share with the concierge's cards.
 *
 * **A chip prefills only what is established.** Its slots hold entities the
 * answer showed (`answer.established`), the question's own predicate, or the one
 * value the reader tapped — never a counterpart the panel picked for them. Every
 * other slot stays empty and the chip lands on the first of them, so the reader
 * chooses who to compare with or which app to check.
 *
 * Rule-based and deterministic: the answer's shape decides the chips.
 */
import type { AskAnswer } from './answers';
import { nextEmptySlot, type VerbId } from './grammar';
import type { AttrPredicate, EntityRef, SlotId, SlotMap, SlotValue } from './slots';

/**
 * A narrower picker for one slot, when the question that opened it already
 * constrains the answer.
 */
export type PickerScope =
  /** Pick an attribute; the value is read from this user's profile — "find users who share Joe's…". */
  | { kind: 'predicate-from-user'; user: EntityRef }
  /** Pick a group from those the app is assigned to — "what's inside a group that grants Salesforce?". */
  | { kind: 'groups-granting-app'; app: EntityRef };

/** A question, partly filled, ready to land in the sentence. */
export interface AskPrefill {
  /** The verb it asks. */
  verb: VerbId;
  /** The slots it fills. */
  slots: SlotMap;
  /** Where the cursor lands: the first empty required slot, or `null` when ready to run. */
  activeSlot: SlotId | null;
  /** A narrower picker for the active slot, when one applies. */
  scope?: PickerScope;
}

/** Build a prefill, landing on its first empty required slot. */
export function prefill(verb: VerbId, slots: SlotMap, scope?: PickerScope): AskPrefill {
  return { verb, slots, activeSlot: nextEmptySlot(verb, slots), ...(scope ? { scope } : {}) };
}

/**
 * The follow-ups an answer offers.
 *
 * @param answer - The settled answer.
 * @param tapped - A value the reader tapped inside the answer — an attribute
 * value on a Compose bar, a user row in a Find list. It is the only value a
 * chip may carry that the answer did not establish on its own.
 * @returns The chips, in display order. Empty for an answer that stopped short:
 * a follow-up to a half-read answer would inherit its gaps.
 */
export function thenChips(answer: AskAnswer, tapped?: SlotValue): AskPrefill[] {
  if (answer.completeness !== 'complete') return [];
  const tappedPredicate: AttrPredicate | undefined =
    tapped && 'attr' in tapped ? tapped : undefined;
  const tappedUser: EntityRef | undefined =
    tapped && 'kind' in tapped && tapped.kind === 'user' ? tapped : undefined;

  switch (answer.verb) {
    case 'compare': {
      const chips = [prefill('access', { u1: answer.a }), prefill('access', { u1: answer.b })];
      // "Why can't B reach the app?" — both entities are in the answer.
      if (answer.focus && !answer.focus.b.reaches) {
        chips.unshift(prefill('access', { u1: answer.b, tgt: answer.focus.app }));
      }
      const group = answer.groups.onlyA[0] ?? answer.groups.onlyB[0];
      if (group) chips.push(prefill('compose', { grp: group }));
      return chips;
    }
    case 'access': {
      const outcome = answer.outcome;
      if (outcome.kind === 'yes') {
        const chips = [prefill('compare', { u1: answer.user })];
        if (outcome.grant.scope === 'GROUP' && outcome.grant.via) {
          chips.unshift(prefill('compose', { grp: outcome.grant.via }));
        }
        return chips;
      }
      if (outcome.kind === 'no') {
        const path = outcome.paths[0];
        const chips = [prefill('compare', { u1: answer.user })];
        if (path) {
          chips.unshift(
            prefill('build', { grp: path.group }),
            prefill('compose', { grp: path.group }),
          );
        }
        return chips;
      }
      return [];
    }
    case 'compose': {
      // Nothing is charted until the reader taps a value, and nothing is proposed
      // either. A tap counts only on an attribute this answer reported.
      const reported = [...answer.signals, ...answer.quiet].some(
        (ranked) => ranked.summary.key === tappedPredicate?.attr,
      );
      return tappedPredicate && reported
        ? [
            prefill('find', { pred: tappedPredicate }),
            prefill('build', { pred: tappedPredicate, grp: answer.group }),
          ]
        : [prefill('build', { grp: answer.group })];
    }
    case 'find': {
      const chips = [prefill('build', { pred: answer.predicate })];
      // A tap counts only on a user this answer listed.
      if (tappedUser && answer.users.some((user) => user.id === tappedUser.id)) {
        chips.push(prefill('compare', { u1: tappedUser }));
      }
      return chips;
    }
    case 'build':
      return [
        prefill('find', { pred: answer.predicate }),
        prefill('compose', { grp: answer.group }),
      ];
  }
}
