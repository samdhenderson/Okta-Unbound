/**
 * @module sidepanel/components/users/profileDraft
 * @description Turns the strings a form control produces back into the types the
 * org's schema declares, works out which attributes actually changed, and
 * validates the ones that did.
 *
 * No React and no I/O. Both editing surfaces hold their draft as a flat
 * `Record<attributeName, string>`, since every control this panel renders produces
 * a string, and this module is the boundary back to an Okta profile patch.
 *
 * The dirty check compares {@link toDisplay} of the coerced draft with
 * {@link toDisplay} of the saved value. Comparing raw values would make `5` and
 * `'5'` a change.
 *
 * Empty means "clear it": an emptied `number` or `checkbox` coerces to
 * `undefined`, never to `0` or `false`. A `required` attribute emptied that way is
 * caught by {@link validateDraft}.
 */
import { toDisplay } from './profileAttributes';
import type { AttributeDescriptor } from './profileAttributes';
import { editControlFor } from './profileEditability';
import type { AttributeEditability, EditControl } from './profileEditability';

/** One attribute whose draft differs from the value currently saved in Okta. */
export interface DraftChange {
  /** The attribute's Okta name — the key of both the draft and the profile patch. */
  readonly name: string;
  /** Its human label, for a confirmation list that must not read as JSON. */
  readonly label: string;
  /** The saved value, stringified. `''` when the attribute was unset. */
  readonly beforeDisplay: string;
  /** The drafted value, stringified the same way. `''` when it is being cleared. */
  readonly afterDisplay: string;
  /** The drafted value in the schema's own type — what is sent to Okta. */
  readonly afterRaw: unknown;
  /**
   * `true` only for `login` — the one change that alters how the user signs in, so
   * a confirmation step can call it out separately.
   */
  readonly changesSignIn: boolean;
}

/** The successful/failed result of coercing one control's string. */
export type CoercionResult = { ok: true; value: unknown } | { ok: false; error: string };

/** The attribute whose change alters how the user signs in. */
const LOGIN_ATTRIBUTE = 'login';

/**
 * A complete decimal or exponent-notation number and nothing else. `Number()`
 * alone accepts `'0x10'`, `'Infinity'` and `' '`, turning each into a value the
 * admin did not write.
 */
const NUMERIC = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * Turn one control's string back into the type the schema declares.
 *
 * @param raw - Exactly what the control produced, untrimmed.
 * @returns The coerced value, or a message naming what is wrong with the text. An
 *   empty `number` or `checkbox` yields `undefined` — the attribute is being
 *   cleared. `text` and `select` pass their string through unchanged, `''`
 *   included, since an empty string is a legitimate value for a string attribute.
 */
export function coerceDraftValue(raw: string, control: EditControl): CoercionResult {
  switch (control) {
    case 'number': {
      const trimmed = raw.trim();
      if (trimmed === '') return { ok: true, value: undefined };
      if (!NUMERIC.test(trimmed)) return { ok: false, error: 'Enter a number.' };
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) return { ok: false, error: 'Enter a number.' };
      return { ok: true, value: parsed };
    }
    case 'checkbox': {
      const trimmed = raw.trim();
      if (trimmed === '') return { ok: true, value: undefined };
      if (trimmed === 'true') return { ok: true, value: true };
      if (trimmed === 'false') return { ok: true, value: false };
      return { ok: false, error: 'Choose either true or false.' };
    }
    case 'text':
    case 'select':
      return { ok: true, value: raw };
  }
}

/** The control an attribute's draft string came from; free text when unknown. */
function controlFor(attribute: AttributeDescriptor): EditControl {
  return editControlFor(attribute.property) ?? 'text';
}

/**
 * Every attribute whose draft differs from the value saved in Okta. An attribute
 * with no draft entry, or one whose draft coerces back to the saved value, never
 * appears. A draft that cannot be coerced *is* reported as a change, carrying the
 * raw string; {@link validateDraft} is what stops it being saved.
 *
 * @param attributes - The attribute inventory, in display order; the result
 *   follows that order.
 */
export function draftDiff(
  attributes: readonly AttributeDescriptor[],
  draft: Readonly<Record<string, string>>,
): DraftChange[] {
  const changes: DraftChange[] = [];

  for (const attribute of attributes) {
    const drafted = draft[attribute.name];
    if (drafted === undefined) continue;

    const beforeDisplay = toDisplay(attribute.raw);
    const coerced = coerceDraftValue(drafted, controlFor(attribute));
    const afterRaw = coerced.ok ? coerced.value : drafted;
    const afterDisplay = coerced.ok ? toDisplay(coerced.value) : drafted;
    if (afterDisplay === beforeDisplay) continue;

    changes.push({
      name: attribute.name,
      label: attribute.label,
      beforeDisplay,
      afterDisplay,
      afterRaw,
      changesSignIn: attribute.name === LOGIN_ATTRIBUTE,
    });
  }

  return changes;
}

/**
 * Client-side validation of the in-flight draft. Shallow by design: only text that
 * is not a number and a required attribute left empty. Pattern, length and
 * uniqueness are Okta's to enforce. A draft for a locked attribute is ignored, not
 * reported — there is no control beside which to show the message.
 *
 * @param editability - Verdicts from `attributeEditability`, keyed by Okta
 *   attribute name — the same key the draft uses.
 * @returns Attribute name → message. Empty when the draft is ready to save.
 */
export function validateDraft(
  attributes: readonly AttributeDescriptor[],
  editability: ReadonlyMap<string, AttributeEditability>,
  draft: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  const errors: Record<string, string> = {};

  for (const attribute of attributes) {
    const drafted = draft[attribute.name];
    if (drafted === undefined) continue;

    const verdict = editability.get(attribute.name);
    if (verdict === undefined || !verdict.editable) continue;

    const coerced = coerceDraftValue(drafted, verdict.control);
    if (!coerced.ok) {
      errors[attribute.name] = coerced.error;
      continue;
    }

    if (verdict.required && (coerced.value === undefined || coerced.value === '')) {
      errors[attribute.name] = 'A value is required.';
    }
  }

  return errors;
}
