/**
 * @module sidepanel/components/rules/builder/sentence/valueTargets
 * @description What a value token knows about its value: its type (for the steps it takes),
 * the words on its chip, and the picker target it opens. For an open step or function picker
 * it also reads the step or call as the current text has it, so a field in the picker never
 * shows a stale value.
 *
 * @see docs/rule-builder.md
 */
import {
  allPlaced,
  rowValues,
  samePath,
} from '../../../../../shared/rules/builder/sentence/editKit';
import { STEPS } from '../../../../../shared/rules/builder/sentence/steps';
import type {
  Sentence,
  SentenceCall,
  SentenceStep,
  SentenceType,
  SentenceValue,
} from '../../../../../shared/rules/builder/sentence/types';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import type { AttributeChoice } from './attributeChoices';
import type { ValueRemoval, ValueTarget } from './valueOptions';

/**
 * A value's type, as far as it is known: an attribute's from the listed
 * choices, a literal's own, a chain's last step's result.
 *
 * @param value - The value.
 * @param choices - The listed attributes.
 * @returns The type, or `unknown`.
 */
export function valueType(value: SentenceValue, choices: readonly AttributeChoice[]): SentenceType {
  switch (value.kind) {
    case 'attribute':
      return (
        choices.find((c) => c.source === value.source && c.name === value.attribute)?.type ??
        'unknown'
      );
    case 'literal':
      return value.t === 'null' ? 'unknown' : value.t;
    case 'chain':
      return STEPS[value.steps[value.steps.length - 1].id].result;
    case 'list':
      return 'list';
    case 'joined':
      return 'text';
    default:
      return 'unknown';
  }
}

/**
 * An attribute chip's words: its path as written, `user.department`, or the
 * internal property it reads.
 *
 * @param value - The attribute.
 * @returns The words. **Untrusted** tenant text.
 */
export function attributeLabel(value: Extract<SentenceValue, { kind: 'attribute' }>): string {
  return `${value.source}.${value.attribute ?? value.internal ?? ''}`;
}

/** Where a value sits, for the picker it opens. */
export interface ValuePlace {
  readonly role: 'subject' | 'value';
  /** The type it should have. */
  readonly want: SentenceType;
  /** Whether Combine is offered. */
  readonly combinable: boolean;
  readonly removal?: ValueRemoval;
  /** Where a step is added, when not the value itself (a chain's base adds after the chain). */
  readonly stepAt?: NodePath;
  /** The type steps follow, when not the value's own (a chain's base: the chain's). */
  readonly stepType?: SentenceType;
}

/**
 * The picker target for a value in a place.
 *
 * @param value - The value.
 * @param place - Where it sits.
 * @param choices - The listed attributes.
 * @returns The target.
 */
export function targetFor(
  value: SentenceValue,
  place: ValuePlace,
  choices: readonly AttributeChoice[],
): ValueTarget {
  return {
    value,
    role: place.role,
    want: place.want,
    type: place.stepType ?? valueType(value, choices),
    stepAt: place.stepAt ?? value.path,
    combinable: place.combinable,
    ...(place.removal ? { removal: place.removal } : {}),
  };
}

/** Every value inside a value, itself first. */
function valuesIn(value: SentenceValue): SentenceValue[] {
  const nested = ((): SentenceValue[] => {
    switch (value.kind) {
      case 'chain':
        return [value.base, ...value.steps.flatMap((step) => step.args)];
      case 'list':
        return [...value.items];
      case 'joined':
        return [...(value.separator ? [value.separator] : []), ...value.parts];
      case 'fallback':
        return [value.first, value.then];
      case 'choice':
        return [value.use, value.otherwise];
      case 'function':
        return [...value.call.args];
      default:
        return [];
    }
  })();
  return [value, ...nested.flatMap(valuesIn)];
}

/**
 * Every value a sentence holds, at any depth: each row's, and a mapping's.
 *
 * @param sentence - The sentence.
 * @returns The values.
 */
function sentenceValues(sentence: Sentence): SentenceValue[] {
  const top =
    sentence.shape === 'conditional-value'
      ? [sentence.use, sentence.otherwise]
      : sentence.shape === 'value'
        ? [sentence.value]
        : [];
  return [...allPlaced(sentence).flatMap(({ item }) => rowValues(item)), ...top].flatMap(valuesIn);
}

/**
 * The step at a path in the current reading, with whether it applies first.
 *
 * @param sentence - The sentence.
 * @param path - The step's node.
 * @returns The step, or `undefined` once it is gone.
 */
export function stepAt(
  sentence: Sentence,
  path: NodePath,
): { step: SentenceStep; first: boolean } | undefined {
  for (const value of sentenceValues(sentence)) {
    if (value.kind !== 'chain') continue;
    const index = value.steps.findIndex((step) => samePath(step.path, path));
    if (index >= 0) return { step: value.steps[index], first: index === 0 };
  }
  return undefined;
}

/**
 * The function call at a path in the current reading.
 *
 * @param sentence - The sentence.
 * @param path - The call's value node.
 * @returns The call, or `undefined` once it is gone.
 */
export function callAt(sentence: Sentence, path: NodePath): SentenceCall | undefined {
  const found = sentenceValues(sentence).find(
    (value) => value.kind === 'function' && samePath(value.call.path, path),
  );
  return found?.kind === 'function' ? found.call : undefined;
}
