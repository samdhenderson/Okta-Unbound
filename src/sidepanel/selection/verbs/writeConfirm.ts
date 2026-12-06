/**
 * @module sidepanel/selection/verbs/writeConfirm
 * @description A verb's confirm colour and reversibility sentence, read off its
 * declared {@link WriteDeclaration}.
 *
 * @remarks
 * - The verb never chooses these, and the surface never writes them.
 * - The run dialog calls these, and so do the verbs' own tests, so "what does this confirm
 *   look like" has one answer wherever it is asked.
 */
import { reversibilityLine, writeTone, type WriteTone } from '../../../shared/reversibility';
import type { BasketVerb } from './types';

/**
 * The confirm control's tone for a verb.
 *
 * A write that declares nothing confirms in `danger`: a missing declaration is a
 * defect `registry.test.ts` catches for registered verbs, and the safe colour is
 * the one that does not invite a skim. A read or a convert writes nothing to
 * Okta and confirms in `primary`.
 *
 * @param verb - The verb at its confirm.
 */
export function verbConfirmTone(verb: BasketVerb): WriteTone {
  if (verb.write) return writeTone(verb.write.effect, verb.write.records);
  return verb.path === 'write' ? 'danger' : 'primary';
}

/**
 * The confirm's one reversibility sentence for a verb, or `undefined` when it
 * declares no write. It is withheld, never guessed.
 *
 * @param verb - The verb at its confirm.
 */
export function verbReversal(verb: BasketVerb): string | undefined {
  return verb.write ? reversibilityLine(verb.write.records) : undefined;
}
