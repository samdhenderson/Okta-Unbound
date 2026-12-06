/**
 * @module shared/rules/dialect/oie
 * @description The Identity Engine EL spelling table: how its method calls and context
 * objects map onto the catalog's dialect-neutral meanings.
 *
 * @remarks
 * - Identity Engine EL writes `user.profile.department.toLowerCase()` where Classic EL
 *   writes `String.toLowerCase(user.department)`. The meaning is the same catalog entry;
 *   only the spelling differs.
 * - Projection reads the spelling into the meaning through this table, and the printer
 *   writes it back the same way, so everything between them (the tree, the sentence lens,
 *   every edit) stays dialect-neutral.
 * - Every entry is taken from Okta's Identity Engine EL reference (okta-expression-language
 *   skill, `identity-engine-policies.md` §3-4). Nothing here is inferred from a name.
 * - Where Okta is silent on grammar, SpEL, which Okta EL is built on, is the authority.
 *
 * @see docs/rule-expression.md
 */

import type { CatalogName, ValueType } from './catalog';

/**
 * A method's catalog meaning, keyed by the kind of receiver it is called on.
 * `contains` is the one method whose meaning depends on its receiver: text
 * contains a substring, a list contains an item.
 */
export interface OieMethod {
  /** The meaning on a text receiver. */
  readonly text?: CatalogName;
  /** The meaning on a list receiver. */
  readonly list?: CatalogName;
  /** The meaning on any receiver: a date-time method, whose receiver nothing types. */
  readonly any?: CatalogName;
}

/**
 * Identity Engine EL methods, by name. The receiver is the catalog entry's
 * first parameter (`s.substringAfter(t)` is `String.substringAfter(s, t)`).
 *
 * `startsWith` and `endsWith` are Java `String` methods SpEL can call, and are
 * read, but Okta's Identity Engine reference does not list them: the
 * `appSignIn` surface refuses them `not-in-oie-reference`, so they are never
 * offered.
 */
export const OIE_METHODS: Readonly<Record<string, OieMethod>> = {
  toLowerCase: { text: 'String.toLowerCase' },
  toUpperCase: { text: 'String.toUpperCase' },
  removeSpaces: { text: 'String.removeSpaces' },
  substringAfter: { text: 'String.substringAfter' },
  substringBefore: { text: 'String.substringBefore' },
  substring: { text: 'String.substring' },
  replace: { text: 'String.replace' },
  replaceFirst: { text: 'String.replaceFirst' },
  length: { text: 'String.len' },
  startsWith: { text: 'String.startsWith' },
  endsWith: { text: 'String.endsWith' },
  contains: { text: 'String.stringContains', list: 'Arrays.contains' },
  isEmpty: { list: 'Arrays.isEmpty' },
  size: { list: 'Arrays.size' },
  add: { list: 'Arrays.add' },
  remove: { list: 'Arrays.remove' },
  flatten: { list: 'Arrays.flatten' },
  versionGreaterThan: { text: 'Version.greaterThan' },
  versionLessThan: { text: 'Version.lessThan' },
  // `$zoned_date_time_object.withinDays(int)` → Boolean, and its siblings
  // (`user.created.withinDays(1)`): relative to now, so no org time zone enters.
  withinDays: { any: 'Within.days' },
  withinHours: { any: 'Within.hours' },
  withinMinutes: { any: 'Within.minutes' },
  withinSeconds: { any: 'Within.seconds' },
};

/**
 * The method name an Identity Engine expression writes for a catalog meaning,
 * or `undefined` when the dialect has no method for it.
 *
 * @param name - A catalog meaning.
 * @returns The method name.
 */
export function oieMethodOf(name: CatalogName): string | undefined {
  for (const [method, meaning] of Object.entries(OIE_METHODS)) {
    if (meaning.text === name || meaning.list === name || meaning.any === name) return method;
  }
  return undefined;
}

/** An Identity Engine context object: what the sign-in request carries. */
export type OieContextSource = 'security' | 'device' | 'session' | 'accessRequest';

/**
 * The typed attributes of each context object, keyed by the path after the
 * object (`security.risk.level` is `security` · `risk.level`), as Okta's
 * Identity Engine reference lists them. A path not listed is not read as an
 * attribute, except under an open prefix ({@link OIE_OPEN_PREFIXES}).
 */
export const OIE_CONTEXT_ATTRIBUTES: Readonly<
  Record<OieContextSource, Readonly<Record<string, ValueType>>>
> = {
  security: {
    'risk.level': 'string',
    behaviors: 'array',
  },
  device: {
    'profile.registered': 'boolean',
    'profile.managed': 'boolean',
    'profile.platform': 'string',
    'profile.osVersion': 'string',
    'profile.diskEncryptionType': 'string',
    'profile.secureHardwarePresent': 'boolean',
    'profile.integrityJailbreak': 'boolean',
    'profile.integrityDebug': 'boolean',
    'profile.integrityEmulator': 'boolean',
    'profile.integrityHook': 'boolean',
    'profile.integrityRepackage': 'boolean',
    'profile.manufacturer': 'string',
    'profile.model': 'string',
    'profile.displayName': 'string',
    'profile.serialNumber': 'string',
    'profile.udid': 'string',
    'profile.sid': 'string',
    'profile.imei': 'string',
    'profile.meid': 'string',
    'profile.tpmPublicKeyHash': 'string',
    'assurance.screenLockType': 'string',
    'caller.binaryIdentifier': 'string',
    'caller.bindingType': 'string',
    'caller.validationStatus': 'string',
    id: 'string',
    'provider.oktaVerify.version': 'string',
    'provider.deviceAccess.joined': 'boolean',
  },
  session: {
    amr: 'array',
    id: 'string',
  },
  // Okta account management policy only (its guide's table).
  accessRequest: {
    operation: 'string',
    'authenticator.key': 'string',
    'authenticator.id': 'string',
    'metadata.type': 'string',
  },
};

/**
 * Context paths under which any attribute is read, untyped: vendor EDR signals
 * (`device.provider.zta.overall`, `device.provider.wsc.antiVirus`, …) are open
 * ended, so the path is read as written and no type is claimed for it.
 */
export const OIE_OPEN_PREFIXES: Readonly<Record<OieContextSource, readonly string[]>> = {
  security: [],
  // Okta: `device.profile.$profile_property` "references a device profile
  // property, including custom-defined properties" — so any profile path reads;
  // the listed ones keep their type.
  device: ['provider.', 'profile.'],
  session: [],
  accessRequest: [],
};

/** The prefix Identity Engine EL reads a user profile attribute through. */
export const OIE_PROFILE_SEGMENT = 'profile';

/**
 * Whether a source is one of the Identity Engine context objects.
 *
 * @param source - A source id.
 * @returns Whether it is `security`, `device`, `session` or `accessRequest`.
 */
export function isOieContextSource(source: string): source is OieContextSource {
  return (
    source === 'security' ||
    source === 'device' ||
    source === 'session' ||
    source === 'accessRequest'
  );
}

/**
 * How a context path reads: a listed attribute with its type, an open-prefix
 * attribute with no type claimed, or not an attribute the reference lists.
 *
 * @param source - The context object.
 * @param path - The dotted path after it.
 * @returns The type, `'unknown'` under an open prefix, or `undefined`.
 */
export function oieContextAttributeType(
  source: OieContextSource,
  path: string,
): ValueType | 'unknown' | undefined {
  const listed = OIE_CONTEXT_ATTRIBUTES[source][path];
  if (listed) return listed;
  const open = OIE_OPEN_PREFIXES[source].some(
    (prefix) => path.startsWith(prefix) && path.length > prefix.length,
  );
  return open ? 'unknown' : undefined;
}
