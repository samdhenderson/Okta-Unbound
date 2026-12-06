/**
 * @module sidepanel/components/rules/builder/sentence/attributeChoices
 * @description The attributes the sentence editor's pickers list, and whether the editor may
 * call an attribute unknown.
 *
 * @remarks
 * - Attributes come from the host, per source (`AttributeOptions`). The surface decides which
 *   sources are listed (`SURFACES[surface].sources`).
 * - A choice's type is the schema's, else the listed JSON-schema type, else `unknown`. It is
 *   never guessed.
 * - An attribute is called unknown only when the schema was loaded and neither it, the listed
 *   attributes nor Okta's top-level user fields have it. The `unknown-attribute` lint reads
 *   it the same way.
 *
 * @see docs/rule-builder.md
 */
import { SURFACES, type SourceId, type Surface } from '../../../../../shared/rules/dialect/catalog';
import {
  isOieContextSource,
  OIE_CONTEXT_ATTRIBUTES,
  oieContextAttributeType,
  type OieContextSource,
} from '../../../../../shared/rules/dialect/oie';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
} from '../../../../../shared/rules/ruleConditionFacts';
import type { SuggestAttribute } from '../../../../../shared/rules/builder/suggest';
import { sentenceTypeOf } from '../../../../../shared/rules/builder/sentence/steps';
import type {
  SentenceLookup,
  SentenceType,
} from '../../../../../shared/rules/builder/sentence/types';
import type { AttributeTypeLookup } from '../../../../../shared/rules/builder/tree/types';
import {
  USER_FIELDS_NOT_FETCHED,
  USER_TOP_LEVEL_FIELDS,
} from '../../../../../shared/ruleEvaluator';

/** The attributes the pickers list, per source. A source with none listed offers none. */
export type AttributeOptions = Readonly<Partial<Record<SourceId, readonly SuggestAttribute[]>>>;

/** One attribute a picker offers. */
export interface AttributeChoice {
  readonly source: SourceId;
  /** The attribute key. **Untrusted.** */
  readonly name: string;
  /** Okta's label for it, when the schema carries one. **Untrusted.** */
  readonly title?: string;
  readonly type: SentenceType;
}

/** A JSON-schema type as a sentence type. */
function jsonType(type: string | undefined): SentenceType {
  switch (type) {
    case 'string':
      return 'text';
    case 'integer':
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return 'list';
    default:
      return 'unknown';
  }
}

/**
 * Every attribute a surface's pickers list, in the host's order.
 *
 * @param attributes - The host's attributes, per source.
 * @param surface - The surface.
 * @param schema - The schema's types, when loaded.
 * @returns The choices.
 */
export function attributeChoices(
  attributes: AttributeOptions,
  surface: Surface,
  schema?: AttributeTypeLookup,
): AttributeChoice[] {
  const sources: readonly SourceId[] = SURFACES[surface].sources;
  return sources.flatMap((source) =>
    (attributes[source] ?? []).map((attribute) => {
      const typed = schema?.(source, attribute.name);
      return {
        source,
        name: attribute.name,
        ...(attribute.title ? { title: attribute.title } : {}),
        type: typed ? sentenceTypeOf(typed) : jsonType(attribute.type),
      };
    }),
  );
}

/** A choice's path as written: `user.department`. */
export const choicePath = (choice: Pick<AttributeChoice, 'source' | 'name'>): string =>
  `${choice.source}.${choice.name}`;

/**
 * Whether a choice matches a search: its key, its path or its label holds the
 * query, ignoring case.
 *
 * @param choice - The choice.
 * @param query - The search, trimmed and lower-cased by the caller.
 * @returns Whether it matches.
 */
export function choiceMatches(choice: AttributeChoice, query: string): boolean {
  if (!query) return true;
  return [choicePath(choice), choice.title ?? ''].some((text) =>
    text.toLowerCase().includes(query),
  );
}

/**
 * The lookup that lets the lens call an attribute unknown, or `undefined`
 * when no schema is loaded (every attribute is then `unchecked`).
 *
 * @param schema - The schema's types.
 * @param attributes - The host's listed attributes.
 * @returns The lookup.
 */
export function attributeLookup(
  schema: AttributeTypeLookup | undefined,
  attributes: AttributeOptions,
): SentenceLookup | undefined {
  if (!schema) return undefined;
  return {
    known: (source, path) =>
      schema(source, path) !== undefined ||
      (attributes[source] ?? []).some((attribute) => attribute.name === path) ||
      (source === 'user' &&
        (USER_TOP_LEVEL_FIELDS.has(path) || USER_FIELDS_NOT_FETCHED.has(path))) ||
      (isOieContextSource(source) && oieContextAttributeType(source, path) !== undefined),
  };
}

/** A context attribute's value type as the JSON-schema type a picker lists. */
const JSON_TYPE = {
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  array: 'array',
} as const;

/**
 * The Identity Engine context attributes an app sign-in expression's pickers
 * list, per context object, from Okta's reference. `device.profile.*` is listed
 * only once `signInDeviceProfileAccepted` is verified true: Okta's own pages
 * disagree on whether a sign-in rule accepts it. Reading is never gated.
 *
 * @param facts - Defaults to {@link RULE_CONDITION_FACTS}.
 * @param accountManagement - Whether the expression is an account management
 *   policy rule's, which also reads `accessRequest`.
 * @returns The options for `security`, `device`, `session` and, for account
 *   management, `accessRequest`.
 */
export function oieContextAttributeOptions(
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
  accountManagement = false,
): AttributeOptions {
  const { state } = facts.signInDeviceProfileAccepted;
  const deviceProfile = state.status === 'verified' && state.value;
  const options = (source: OieContextSource): SuggestAttribute[] =>
    Object.entries(OIE_CONTEXT_ATTRIBUTES[source])
      .filter(([path]) => source !== 'device' || deviceProfile || !path.startsWith('profile.'))
      .map(([name, type]) => ({ name, type: JSON_TYPE[type] }));
  return {
    security: options('security'),
    device: options('device'),
    session: options('session'),
    ...(accountManagement ? { accessRequest: options('accessRequest') } : {}),
  };
}
