/**
 * @module sidepanel/export/filter/profileFields
 * @description The org's custom user attributes, as condition-builder fields.
 *
 * Read from the profile schema (`GET /api/v1/meta/schemas/user/default`,
 * `definitions.custom.properties`) — never guessed from the rows. Okta's Users
 * `search` covers "any user profile attribute, including custom-defined
 * attributes" with `sw`, `eq` and `co`, and `co` only on four base attributes, so
 * a custom attribute is offered:
 *
 * - `string` — `eq`, `sw`; with an `enum` / `oneOf` of strings, `eq` from that list
 * - `number` / `integer` — `eq`
 * - `boolean` — `eq`, `true` or `false`
 *
 * Arrays and objects are withheld (Advanced only): no citation pins how the
 * builder should write their operands.
 *
 * **An attribute name is org data and end-user-controllable.** It becomes part of
 * the attribute path in the expression, so a name that is not a plain identifier
 * (`[A-Za-z][A-Za-z0-9_]*`, at most 100 characters) is withheld rather than
 * escaped — there is no quoting for a path in Okta's filter syntax. The title is
 * display text only and never reaches the wire.
 */
import type { OktaUserProfileSchema } from '@/shared/schemas/okta';
import type { FilterField } from '../types';
import { USERS_SEARCH_OPERATORS } from './citations';

/** A custom attribute name the builder will write into a path. */
export const CUSTOM_ATTRIBUTE_NAME = /^[A-Za-z][A-Za-z0-9_]{0,99}$/;

/** The longest custom attribute label shown in the picker. */
const MAX_LABEL = 80;

/** The most enum values offered for one custom attribute. */
const MAX_VALUES = 100;

/** What reading the schema produced. */
export interface CustomUserFields {
  /** The custom attributes the builder offers. */
  fields: FilterField[];
  /** How many custom attributes were withheld (bad name, unsupported type, or a clash). */
  withheld: number;
}

/** A schema property's enum values, when every one is a string. */
function stringValues(property: {
  enum?: unknown[];
  oneOf?: unknown[];
}): { value: string; label: string }[] | null {
  if (Array.isArray(property.oneOf) && property.oneOf.length > 0) {
    const values: { value: string; label: string }[] = [];
    for (const entry of property.oneOf) {
      if (typeof entry !== 'object' || entry === null) return null;
      const { const: value, title } = entry as { const?: unknown; title?: unknown };
      if (typeof value !== 'string') return null;
      values.push({ value, label: typeof title === 'string' ? title.slice(0, MAX_LABEL) : value });
    }
    return values.slice(0, MAX_VALUES);
  }
  if (Array.isArray(property.enum) && property.enum.length > 0) {
    if (!property.enum.every((value): value is string => typeof value === 'string')) return null;
    return property.enum.slice(0, MAX_VALUES).map((value) => ({ value, label: value }));
  }
  return null;
}

/**
 * The org's custom user attributes as builder fields.
 *
 * @param schema - The validated profile schema.
 * @param declared - The descriptor's own fields; a custom attribute whose path
 *   clashes with one is withheld (the declared field already offers it).
 */
export function customUserFields(
  schema: OktaUserProfileSchema,
  declared: readonly FilterField[],
): CustomUserFields {
  const properties = schema.definitions?.custom?.properties ?? {};
  const taken = new Set(declared.map((field) => field.path));
  const fields: FilterField[] = [];
  let withheld = 0;

  for (const [name, property] of Object.entries(properties)) {
    const path = `profile.${name}`;
    if (!CUSTOM_ATTRIBUTE_NAME.test(name) || taken.has(path)) {
      withheld += 1;
      continue;
    }
    const label = `${(property.title ?? name).slice(0, MAX_LABEL)} (custom)`;
    const base = { path, label, custom: true } as const;

    if (property.type === 'string') {
      const values = stringValues(property);
      if (values) {
        fields.push({ ...base, type: 'enum', operators: { eq: USERS_SEARCH_OPERATORS }, values });
      } else if (property.enum !== undefined || property.oneOf !== undefined) {
        // An enum we cannot read as strings: offering free text would invite
        // values the schema forbids.
        withheld += 1;
        continue;
      } else {
        fields.push({
          ...base,
          type: 'string',
          operators: { eq: USERS_SEARCH_OPERATORS, sw: USERS_SEARCH_OPERATORS },
        });
      }
    } else if (property.type === 'number' || property.type === 'integer') {
      fields.push({ ...base, type: 'number', operators: { eq: USERS_SEARCH_OPERATORS } });
    } else if (property.type === 'boolean') {
      fields.push({
        ...base,
        type: 'boolean',
        operators: { eq: USERS_SEARCH_OPERATORS },
        values: [
          { value: 'true', label: 'true' },
          { value: 'false', label: 'false' },
        ],
      });
    } else {
      withheld += 1;
      continue;
    }
    taken.add(path);
  }

  fields.sort((a, b) => a.label.localeCompare(b.label));
  return { fields, withheld };
}
