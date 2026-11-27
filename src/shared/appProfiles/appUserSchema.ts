/**
 * @module shared/appProfiles/appUserSchema
 * @description What an app's assignment profile is made of, and which of its
 * attributes a group could hold: the app user schema and its Okta→App mappings,
 * normalised from their zod-validated responses, then reduced to the
 * **comparable** attributes the assignment-profile analysis works over.
 *
 * Pure: no I/O, no React. The readers live in
 * `sidepanel/hooks/useOktaApi/appProfileOperations`; the analysis in
 * `sidepanel/components/apps/profiles/assignmentProfiles`. Features-plan **K**
 * (Mappings) reads the same normalised shapes.
 *
 * Exclusion is a reason code, never a string written for a human
 * (`docs/claims.md`). Only a **user-personal** attribute is excluded for what it
 * is; a **mapped** attribute is included — a mapping is a default an
 * assignment can override, so whether a value follows it is a per-user
 * question (see {@link checkMappedValue}).
 *
 * Expressions are Okta EL from Okta (**untrusted**): parsed by the rule
 * evaluator's real parser and walked against its allow-list, never executed,
 * never logged.
 */

import type { OktaUser } from '../types';
import type { OktaAppUserSchemaResponse, OktaProfileMapping } from '../schemas/okta';
import { checkRuleNodeSupport, evaluateRuleNode, parseRuleExpression } from '../ruleEvaluator';
import { canonicalValue, sameValue, isCanonicalArray, type CanonicalValue } from './profileValues';

/** One attribute of an app user schema, as the analysis reads it. */
export interface AppUserSchemaAttribute {
  /** The attribute's key in an app-user `profile`. Org data. */
  readonly name: string;
  /** Its display title, or `null` when the schema gave none. Org data. */
  readonly title: string | null;
  /** The JSON-schema `type`, or `null` when absent. */
  readonly type: string | null;
  /** An array attribute's element type (`items.type`), or `null`. */
  readonly itemType: string | null;
  /**
   * `SELF` (user personal), `NONE` (group-settable), or the raw string Okta
   * sent when it is neither. An absent `scope` reads as `NONE`, Okta's
   * documented default.
   */
  readonly scope: string;
  /** `true` when `union` is `ENABLE` — *Combine values across groups*. */
  readonly union: boolean;
}

/** An app's user schema: every base and custom attribute. */
export interface AppUserSchema {
  readonly attributes: readonly AppUserSchemaAttribute[];
}

/** A mapping property's push setting: create and update, or create only. */
export type MappingPushStatus = 'PUSH' | 'DONT_PUSH';

/** One mapped app attribute's expression and push setting. */
export interface MappedExpression {
  /** Okta EL. **Untrusted** — never log it. */
  readonly expression: string;
  /** `null` when Okta sent no recognised push status. */
  readonly pushStatus: MappingPushStatus | null;
}

/**
 * One Okta→App profile mapping. An org with several user types holds one
 * mapping per type, so a user's mapping is the one whose source is their type.
 */
export interface OktaToAppMapping {
  /** The mapping id (`prm…`). */
  readonly mappingId: string;
  /** The Okta user type the mapping reads from (`source.id`, `oty…`). */
  readonly userTypeId: string;
  /** Mapped target attributes. An attribute with a null expression is not mapped. */
  readonly properties: ReadonlyMap<string, MappedExpression>;
}

/** Every Okta→App mapping that targets one app. */
export type AppProfileMappings = readonly OktaToAppMapping[];

/** Normalise a validated app-user-schema response into an {@link AppUserSchema}. */
export function normalizeAppUserSchema(response: OktaAppUserSchemaResponse): AppUserSchema {
  const blocks = [
    response.definitions?.base?.properties ?? {},
    response.definitions?.custom?.properties ?? {},
  ];
  const attributes: AppUserSchemaAttribute[] = [];
  const seen = new Set<string>();
  for (const block of blocks) {
    for (const [name, property] of Object.entries(block)) {
      if (seen.has(name)) continue;
      seen.add(name);
      attributes.push({
        name,
        title: property.title ?? null,
        type: property.type ?? null,
        itemType: property.items?.type ?? null,
        scope: property.scope ?? 'NONE',
        union: property.union === 'ENABLE',
      });
    }
  }
  return { attributes };
}

/**
 * Normalise one validated mapping into an {@link OktaToAppMapping}, or `null`
 * when it is not Okta→App (its source is not a user type).
 */
export function normalizeOktaToAppMapping(mapping: OktaProfileMapping): OktaToAppMapping | null {
  if (mapping.source.type !== 'user') return null;
  const properties = new Map<string, MappedExpression>();
  for (const [name, property] of Object.entries(mapping.properties ?? {})) {
    if (typeof property.expression !== 'string' || property.expression.trim() === '') continue;
    const push = property.pushStatus;
    properties.set(name, {
      expression: property.expression,
      pushStatus: push === 'PUSH' || push === 'DONT_PUSH' ? push : null,
    });
  }
  return { mappingId: mapping.id, userTypeId: mapping.source.id, properties };
}

/** The value type a comparable attribute holds. */
export type ComparableValueType = 'string' | 'number' | 'integer' | 'boolean' | 'array';

/**
 * Why an attribute is left out of the comparison.
 *
 * - `user-personal` — `scope: SELF`: no group can set it, so no group can hold it.
 * - `unknown-scope` — a `scope` that is neither `SELF` nor `NONE`.
 * - `unsupported-type` — a type the comparison does not model (an object, a
 *   reference array, or no type at all).
 * - `expression-not-evaluated` — mapped by an expression this repo's evaluator
 *   cannot walk, so whether a value follows it cannot be told.
 */
export type AttributeExclusionReason =
  'user-personal' | 'unknown-scope' | 'unsupported-type' | 'expression-not-evaluated';

/** The attribute's mapping, per Okta user type. */
export interface AttributeMapping {
  readonly byUserType: ReadonlyMap<string, MappedExpression>;
}

/** An attribute the analysis compares. */
export interface ComparableAttribute {
  readonly name: string;
  readonly title: string | null;
  readonly valueType: ComparableValueType;
  /** *Combine values across groups* — only ever `true` on an array. */
  readonly union: boolean;
  /** Its Okta→App mapping, or `null` when no user type maps it. */
  readonly mapping: AttributeMapping | null;
}

/** An attribute left out, with the reason code. */
export interface ExcludedAttribute {
  readonly name: string;
  readonly title: string | null;
  readonly reason: AttributeExclusionReason;
}

/** {@link comparableAttributes}' answer. */
export interface ComparableAttributeSet {
  readonly included: readonly ComparableAttribute[];
  readonly excluded: readonly ExcludedAttribute[];
}

const SCALAR_TYPES: ReadonlySet<string> = new Set(['string', 'number', 'integer', 'boolean']);
const ARRAY_ITEM_TYPES: ReadonlySet<string> = new Set(['string', 'number', 'integer']);

/** Whether the rule evaluator can walk an expression at all (grammar gate). */
function expressionIsEvaluable(expression: string): boolean {
  const parsed = parseRuleExpression(expression);
  return parsed.ok && checkRuleNodeSupport(parsed.ast).supported;
}

function valueTypeOf(attribute: AppUserSchemaAttribute): ComparableValueType | null {
  if (attribute.type === 'array') {
    return attribute.itemType && ARRAY_ITEM_TYPES.has(attribute.itemType) ? 'array' : null;
  }
  return attribute.type && SCALAR_TYPES.has(attribute.type)
    ? (attribute.type as ComparableValueType)
    : null;
}

/**
 * Split an app's attributes into the ones a group could hold and the ones it
 * could not, each excluded one with its reason code.
 *
 * @param schema - The app user schema.
 * @param mappings - Every Okta→App mapping targeting the app (`[]` for none).
 * @returns `included` in schema order, and `excluded` with reasons. Pure.
 */
export function comparableAttributes(
  schema: AppUserSchema,
  mappings: AppProfileMappings,
): ComparableAttributeSet {
  const included: ComparableAttribute[] = [];
  const excluded: ExcludedAttribute[] = [];
  for (const attribute of schema.attributes) {
    const { name, title } = attribute;
    if (attribute.scope === 'SELF') {
      excluded.push({ name, title, reason: 'user-personal' });
      continue;
    }
    if (attribute.scope !== 'NONE') {
      excluded.push({ name, title, reason: 'unknown-scope' });
      continue;
    }
    const valueType = valueTypeOf(attribute);
    if (!valueType) {
      excluded.push({ name, title, reason: 'unsupported-type' });
      continue;
    }
    const byUserType = new Map<string, MappedExpression>();
    for (const mapping of mappings) {
      const mapped = mapping.properties.get(name);
      if (mapped) byUserType.set(mapping.userTypeId, mapped);
    }
    if ([...byUserType.values()].some((mapped) => !expressionIsEvaluable(mapped.expression))) {
      excluded.push({ name, title, reason: 'expression-not-evaluated' });
      continue;
    }
    included.push({
      name,
      title,
      valueType,
      union: valueType === 'array' && attribute.union,
      mapping: byUserType.size > 0 ? { byUserType } : null,
    });
  }
  return { included, excluded };
}

/**
 * Why one user's mapped value could not be checked against its mapping.
 *
 * - `okta-profile-not-read` — the Okta user (or their user type) did not come
 *   back with the assignment, so the expression has nothing to read.
 * - `expression-not-evaluated` — the evaluator could not resolve it for this
 *   user, or it resolved to a value of another type than the attribute's.
 * - `mapping-yields-null` — it resolves to `null` for this user. Whether Okta
 *   then clears the attribute or keeps the previous value is undocumented.
 */
export type MappingUncheckedCause =
  'okta-profile-not-read' | 'expression-not-evaluated' | 'mapping-yields-null';

/**
 * Whether one user's stored value follows the mapping their user type applies.
 *
 * `differs-from-mapping` is the fact, not its cause: an admin override, or a
 * create-only (`DONT_PUSH`) value set before the Okta profile changed, or a
 * mapping edit not yet re-applied. `pushStatus` rides along so a reader can say
 * which kinds of cause are possible.
 */
export type MappingCheck =
  | { readonly status: 'unmapped' }
  | { readonly status: 'follows-mapping' }
  | { readonly status: 'differs-from-mapping'; readonly pushStatus: MappingPushStatus | null }
  | { readonly status: 'unchecked'; readonly cause: MappingUncheckedCause };

/**
 * The Okta user a mapping expression reads, with their user type — the type
 * picks which mapping applies. Read from `_embedded.user` (`expand=user`).
 */
export interface MappingSubject {
  /** The validated Okta user. **PII** — evaluated, never stored or logged. */
  readonly user: OktaUser;
  /** Their user type id (`type.id`), or `null` when Okta did not send one. */
  readonly userTypeId: string | null;
}

/** Whether a resolved expression value has the attribute's value type. */
function fitsValueType(value: CanonicalValue, valueType: ComparableValueType): boolean {
  if (value === null) return true;
  if (valueType === 'array') return isCanonicalArray(value);
  if (valueType === 'integer') return typeof value === 'number' && Number.isInteger(value);
  return typeof value === valueType;
}

/**
 * Check one user's stored value for a mapped attribute against the value their
 * mapping yields from their Okta profile.
 *
 * @param attribute - The comparable attribute (with its mapping).
 * @param stored - The user's canonical stored value.
 * @param subject - The user's validated Okta user and their user type id, or
 * `null` when the Okta user was not read.
 * @returns A {@link MappingCheck}. Pure; never throws.
 */
export function checkMappedValue(
  attribute: ComparableAttribute,
  stored: CanonicalValue,
  subject: MappingSubject | null,
): MappingCheck {
  if (!attribute.mapping) return { status: 'unmapped' };
  if (!subject || !subject.userTypeId) {
    return { status: 'unchecked', cause: 'okta-profile-not-read' };
  }
  const mapped = attribute.mapping.byUserType.get(subject.userTypeId);
  if (!mapped) return { status: 'unmapped' };

  const parsed = parseRuleExpression(mapped.expression);
  if (!parsed.ok) return { status: 'unchecked', cause: 'expression-not-evaluated' };
  const evaluation = evaluateRuleNode(parsed.ast, { user: subject.user });
  if (!evaluation.resolved) return { status: 'unchecked', cause: 'expression-not-evaluated' };
  const expected = canonicalValue(evaluation.value);
  if (expected === null) return { status: 'unchecked', cause: 'mapping-yields-null' };
  if (!fitsValueType(expected, attribute.valueType)) {
    return { status: 'unchecked', cause: 'expression-not-evaluated' };
  }
  return sameValue(expected, stored)
    ? { status: 'follows-mapping' }
    : { status: 'differs-from-mapping', pushStatus: mapped.pushStatus };
}
