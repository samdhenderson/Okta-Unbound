/**
 * @module sidepanel/ask/grammar
 * @description Each Ask verb as the sentence a reader completes: words, and the
 * slots between them.
 *
 * A grammar is data, so the sentence the reader sees, the slots `ready` checks,
 * and the order auto-advance walks are all read from one place and cannot
 * disagree.
 */
import { SLOT_KIND, type SlotId, type SlotKind, type SlotMap } from './slots';

/** The five Ask verbs. A routing code; the pill's label is copy. */
export type VerbId = 'compare' | 'access' | 'compose' | 'find' | 'build';

/** One piece of a sentence. */
export type Token =
  | {
      /** A fixed word. */
      t: 'word';
      /** The word as shown. */
      text: string;
    }
  | {
      /** A hole the reader fills. */
      t: 'slot';
      /** Which slot of the shared map it reads and writes. */
      id: SlotId;
      /** The slot's kind, from {@link SLOT_KIND}. */
      kind: SlotKind;
      /** What the empty hole says. */
      placeholder: string;
      /** Whether the verb can run with it empty. */
      required: boolean;
    };

const word = (text: string): Token => ({ t: 'word', text });
const slot = (id: SlotId, placeholder: string, required = true): Token => ({
  t: 'slot',
  id,
  kind: SLOT_KIND[id],
  placeholder,
  required,
});

/** Every verb's sentence, in reading order. */
export const GRAMMARS: Readonly<Record<VerbId, readonly Token[]>> = {
  compare: [
    word('Compare'),
    slot('u1', 'someone'),
    word('with'),
    slot('u2', 'someone else'),
    word('on'),
    slot('app', 'any app', false),
  ],
  access: [word('Can'), slot('u1', 'someone'), word('reach'), slot('tgt', 'an app'), word('?')],
  compose: [word('What’s'), word('inside'), slot('grp', 'a group'), word('?')],
  find: [word('Find'), word('users'), word('where'), slot('pred', 'attribute = value')],
  build: [
    word('Add'),
    word('users'),
    word('where'),
    slot('pred', 'attribute = value'),
    word('to'),
    slot('grp', 'a group'),
  ],
};

/** The verbs in the order the verb strip shows them. */
export const VERB_ORDER: readonly VerbId[] = ['compare', 'access', 'compose', 'build', 'find'];

/**
 * The slots a verb's sentence names, in reading order.
 *
 * @param verb - The verb.
 * @param requiredOnly - `true` to omit optional slots.
 * @returns Slot ids, in reading order.
 */
export function slotsOf(verb: VerbId, requiredOnly = false): SlotId[] {
  const ids: SlotId[] = [];
  for (const token of GRAMMARS[verb]) {
    if (token.t === 'slot' && (!requiredOnly || token.required)) ids.push(token.id);
  }
  return ids;
}

/**
 * Whether a verb has every required slot filled.
 *
 * @param verb - The verb.
 * @param slots - The shared map.
 * @returns `true` when the verb may run.
 */
export function isReady(verb: VerbId, slots: SlotMap): boolean {
  return slotsOf(verb, true).every((id) => slots[id] !== undefined);
}

/**
 * The first empty required slot in reading order — where auto-advance lands.
 *
 * @param verb - The verb.
 * @param slots - The shared map.
 * @param after - Look only past this slot, wrapping to the start, so filling
 * `u2` does not jump back to a `u1` the reader deliberately left for later.
 * @returns The slot id, or `null` when the verb is ready.
 */
export function nextEmptySlot(verb: VerbId, slots: SlotMap, after?: SlotId): SlotId | null {
  const required = slotsOf(verb, true);
  const start = after === undefined ? 0 : required.indexOf(after) + 1;
  const ordered = [...required.slice(start), ...required.slice(0, start)];
  return ordered.find((id) => slots[id] === undefined) ?? null;
}
