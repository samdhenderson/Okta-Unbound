/**
 * @module shared/rules/builder/tree/schema
 * @description Attribute types for the expression tree, read from an org's profile schema.
 *
 * @remarks
 * - `projectTree` takes an {@link AttributeTypeLookup} rather than a schema, so a surface
 *   that reads other sources (a mapping's `appuser`) can supply its own.
 * - This module builds the lookup for the one schema the panel loads today: the default user
 *   profile.
 * - A schema type the tree has no value type for (`object`, a missing `type`) is left
 *   untyped, never mapped by resemblance.
 *
 * @see docs/rule-builder.md
 */

import type { ValueType } from '../../dialect/catalog';
import type { OktaUserProfileSchema } from '../../../schemas/okta';
import { schemaTypes } from '../lint/walk';
import type { AttributeTypeLookup } from './types';

/** Okta schema `type` → tree value type. `integer` is a number to the evaluator. */
const VALUE_TYPE_BY_SCHEMA_TYPE: Readonly<Record<string, ValueType>> = {
  string: 'string',
  number: 'number',
  integer: 'number',
  boolean: 'boolean',
  array: 'array',
};

/**
 * The attribute lookup for the default user-profile schema: `user.<path>`
 * typed by its base or custom property, and every other source untyped.
 *
 * @param schema - The validated `GET /api/v1/meta/schemas/user/default` response.
 * @returns A lookup answering only for the `user` source.
 */
export function userProfileTypes(schema: OktaUserProfileSchema): AttributeTypeLookup {
  const types = schemaTypes(schema);
  return (source, path) => {
    if (source !== 'user') return undefined;
    const type = types.get(path);
    return type !== undefined &&
      Object.prototype.hasOwnProperty.call(VALUE_TYPE_BY_SCHEMA_TYPE, type)
      ? VALUE_TYPE_BY_SCHEMA_TYPE[type]
      : undefined;
  };
}
