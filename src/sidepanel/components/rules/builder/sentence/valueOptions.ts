/**
 * @module sidepanel/components/rules/builder/sentence/valueOptions
 * @description Builds the value picker's sections: use what was typed, the attributes that fit
 * (✓ on the current one), the function steps the value takes, Combine, and Remove for a part
 * or a fallback.
 *
 * @remarks
 * - Combine (join with more text, or fall back to another value) is offered on a value, never
 *   on a subject.
 *
 * @see docs/rule-builder.md
 */
import type { PopoverSection } from '../../../shared';
import { SURFACES } from '../../../../../shared/rules/dialect/catalog';
import {
  offeredSteps,
  type OfferContext,
} from '../../../../../shared/rules/builder/sentence/availability';
import { STEPS } from '../../../../../shared/rules/builder/sentence/steps';
import type {
  SentenceType,
  SentenceValue,
  StepId,
} from '../../../../../shared/rules/builder/sentence/types';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import { choiceMatches, choicePath, type AttributeChoice } from './attributeChoices';
import { STEP_LABEL } from './sentenceCopy';
import { ADD_TEXT, VALUE_TEXT } from './sentenceLabels';

/** How a value can be taken out of what holds it. */
export type ValueRemoval =
  | { readonly kind: 'part'; readonly joined: NodePath; readonly index: number }
  | { readonly kind: 'fallback'; readonly fallback: NodePath };

/** The value a picker is open on. */
export interface ValueTarget {
  /** The value. */
  readonly value: SentenceValue;
  /** A condition's subject, or any other value. */
  readonly role: 'subject' | 'value';
  /** The type the value should have; `unknown` lists every attribute. */
  readonly want: SentenceType;
  /** The value's own type, for the steps it takes. */
  readonly type: SentenceType;
  /** Where a step is added: the outermost node of the value (a chain's last step). */
  readonly stepAt: NodePath;
  /** Whether Combine is offered: a value not already inside joined text or a fallback. */
  readonly combinable: boolean;
  /** How the value is removed from what holds it, when it can be. */
  readonly removal?: ValueRemoval;
}

/** What the value picker's options do. */
export interface ValueHandlers {
  onText: (value: string) => void;
  onNumber: (value: number) => void;
  onAttribute: (choice: AttributeChoice) => void;
  onStep: (step: StepId) => void;
  onJoin: () => void;
  onFallback: () => void;
  onRemove: (removal: ValueRemoval) => void;
}

/** What the value picker's sections are built from. */
export interface ValueInput {
  /** The search as typed. **Untrusted.** */
  readonly query: string;
  readonly target: ValueTarget;
  readonly choices: readonly AttributeChoice[];
  readonly offer: OfferContext;
  readonly handlers: ValueHandlers;
}

/** A step option's label: "Part after…", "List item…". */
function stepOptionLabel(step: StepId): string {
  if (step === 'item') return VALUE_TEXT.listItem;
  const label = STEP_LABEL[step];
  return `${label[0].toUpperCase()}${label.slice(1)}${STEPS[step].params.length ? '…' : ''}`;
}

/** Whether a value is an attribute, or one with steps: what takes another step. */
const takesSteps = (value: SentenceValue): boolean =>
  value.kind === 'attribute' || value.kind === 'chain';

/**
 * The value picker's sections.
 *
 * @param input - See {@link ValueInput}.
 * @returns The sections, in the handoff's order.
 */
export function valueSections({
  query,
  target,
  choices,
  offer,
  handlers,
}: ValueInput): PopoverSection[] {
  const typed = query.trim();
  const q = typed.toLowerCase();
  const match = (...texts: string[]) => !q || texts.some((text) => text.toLowerCase().includes(q));
  const { value, role, want } = target;
  const number = typed === '' ? Number.NaN : Number(typed);
  const asNumber = want === 'number' && Number.isFinite(number);
  const sources: readonly string[] = SURFACES[offer.surface].sources;

  const typedOptions =
    role === 'value' && typed && (asNumber || want !== 'number')
      ? [
          asNumber
            ? {
                id: 'use-number',
                label: VALUE_TEXT.asNumber(typed),
                meta: 'number',
                onSelect: () => handlers.onNumber(number),
              }
            : {
                id: 'use-text',
                label: VALUE_TEXT.asText(typed),
                meta: 'text',
                onSelect: () => handlers.onText(typed),
              },
        ]
      : [];
  const attributes = choices
    .filter(
      (choice) =>
        (want === 'unknown' || choice.type === 'unknown' || choice.type === want) &&
        choiceMatches(choice, q),
    )
    .map((choice) => ({
      id: `attr-${choicePath(choice)}`,
      label: choice.title ?? choice.name,
      meta:
        choice.type === 'unknown' ? choicePath(choice) : `${choicePath(choice)} · ${choice.type}`,
      metaMono: true,
      checked:
        value.kind === 'attribute' &&
        value.source === choice.source &&
        value.attribute === choice.name,
      onSelect: () => handlers.onAttribute(choice),
    }));
  const steps = takesSteps(value)
    ? offeredSteps(target.type, offer)
        .filter((step) => match(stepOptionLabel(step), String(STEPS[step].fn)))
        .map((step) => ({
          id: `step-${step}`,
          label: stepOptionLabel(step),
          meta: STEPS[step].fn === 'index' ? 'list[n]' : String(STEPS[step].fn),
          metaMono: true,
          onSelect: () => handlers.onStep(step),
        }))
    : [];
  const combine =
    role === 'value' && target.combinable
      ? [
          {
            id: 'join',
            label: VALUE_TEXT.join,
            meta: 'a + b',
            metaMono: true,
            onSelect: handlers.onJoin,
          },
          {
            id: 'fallback',
            label: VALUE_TEXT.fallback,
            meta: 'a ?: b',
            metaMono: true,
            onSelect: handlers.onFallback,
          },
        ].filter((option) => match(option.label, 'combine'))
      : [];
  const { removal } = target;
  const remove = removal
    ? [
        {
          id: 'remove',
          label: removal.kind === 'part' ? VALUE_TEXT.removePart : VALUE_TEXT.removeFallback,
          onSelect: () => handlers.onRemove(removal),
        },
      ]
    : [];
  const notOffered =
    !sources.includes('appuser') && match(ADD_TEXT.appUser, 'appuser')
      ? [
          {
            id: 'appuser',
            label: ADD_TEXT.appUser,
            disabledReason: ADD_TEXT.appUserReason,
            onSelect: () => undefined,
          },
        ]
      : [];

  return [
    { id: 'typed', title: VALUE_TEXT.useAsTyped, options: typedOptions },
    { id: 'attributes', title: VALUE_TEXT.attributes, options: attributes },
    { id: 'steps', title: VALUE_TEXT.steps, options: steps },
    { id: 'combine', title: VALUE_TEXT.combine, options: combine },
    { id: 'remove', title: VALUE_TEXT.remove, options: remove },
    { id: 'not-offered', title: ADD_TEXT.notOffered, options: notOffered },
  ];
}
