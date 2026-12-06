/**
 * @module sidepanel/components/users/profileEditability
 * @description Decides whether one profile attribute may be edited here and, when it may not, says
 * why in a sentence an admin can act on.
 *
 * @remarks
 * - Pure: a descriptor and a user in, a verdict out. Both editing surfaces (the Profile pane and
 *   the two-user Compare view) ask this module, so the two cannot disagree about the same
 *   attribute.
 * - The gate is deny-by-default. Okta's schema fields (`mutability`, `type`, `master.type`) are
 *   `z.string()` rather than enums, so an unrecognized value arrives as a plain string and is
 *   always a reason to lock.
 * - Mastering is a per-user fact. A schema `master` block describes the org, and the user's own
 *   profile-source apps ({@link ProfileMastering}) decide whether it reaches this person. An
 *   attribute only unlocks when that app list has loaded completely, because a partial list
 *   cannot prove an absence.
 */
import type { OktaUser } from '../../../shared/types';
import type { OktaUserSchemaProperty } from '../../../shared/schemas/okta';
import type { AttributeDescriptor } from './profileAttributes';

/** The kind of control an editable attribute is rendered with. */
export type EditControl = 'text' | 'number' | 'select' | 'checkbox';

/**
 * Why an attribute cannot be edited here.
 *
 * - `system`: a top-level user field, not part of `user.profile`.
 * - `read-only`: Okta reports it read-only, or an unrecognized mutability.
 * - `write-only`: Okta accepts a value but never returns one.
 * - `externally-mastered`: the attribute's `master` block names a non-Okta source.
 * - `account-mastered`: the account's credentials are mastered outside Okta.
 * - `unsupported-type`: an array/object attribute, or an unidentifiable type.
 * - `not-in-schema`: the org's schema never described the attribute.
 */
export type LockReason =
  | 'system'
  | 'read-only'
  | 'write-only'
  | 'externally-mastered'
  | 'account-mastered'
  | 'unsupported-type'
  | 'not-in-schema';

/** What is known about the profile sources attached to **this** user. */
export interface ProfileMastering {
  /**
   * App id → label, for the apps Okta reports as a profile source for this user.
   *
   * `undefined` is not "no sources": it means the walk did not finish, so nothing
   * can be proven absent and every externally-mastered attribute stays locked. An
   * **empty map** is a completed walk that found none, and unlocks them.
   */
  readonly profileSources?: ReadonlyMap<string, string>;
}

/**
 * Build a {@link ProfileMastering} from an app-assignment walk.
 *
 * @param complete - Whether the pagination walk finished. `false` discards the
 *   rows: the only question asked of them is whether an app is *missing*.
 */
export function profileMastering(
  apps:
    | readonly {
        readonly id: string;
        readonly label: string;
        readonly isProfileSource?: boolean;
      }[]
    | undefined,
  complete: boolean,
): ProfileMastering {
  if (apps === undefined || !complete) return {};

  const profileSources = new Map<string, string>();
  for (const app of apps) {
    // Strictly `=== true`: an absent flag is an app whose features we could not
    // read, and this map's emptiness is what unlocks an attribute.
    if (app.isProfileSource === true) profileSources.set(app.id, app.label);
  }
  return { profileSources };
}

/** One choice of a `select`-rendered attribute. */
export interface EditOption {
  /** The value written back to Okta. */
  value: string;
  /** The visible text: the schema's `oneOf` title when it supplied one. */
  label: string;
}

/** The verdict for one attribute: either how to edit it, or why it is locked. */
export type AttributeEditability =
  | {
      readonly editable: true;
      /** Which control renders it. */
      readonly control: EditControl;
      /** The allowed choices, present only when `control` is `select`. */
      readonly options?: readonly EditOption[];
      /** Whether Okta requires a value: an emptied field is a validation error. */
      readonly required: boolean;
    }
  | {
      readonly editable: false;
      /** Which gate closed. */
      readonly reason: LockReason;
      /** A complete sentence for the UI, safe to render as-is. */
      readonly explanation: string;
      /** The mastering system, named, when that is why the attribute is locked. */
      readonly source?: string;
    };

/**
 * The one `master.type` / `credentials.provider.type` value that means "Okta owns
 * this". Neither set is validated as an enum, so every other value, recognized
 * or not, counts as external.
 */
const OKTA_MASTER = 'OKTA';

/**
 * The one `master.type` whose scope is decided per user: the attribute follows
 * the org's profile-source order, so the only question left is whether this user
 * is attached to a source. Every other non-{@link OKTA_MASTER} value
 * (`OVERRIDE`, or anything a future Okta release adds) locks unconditionally.
 */
const PROFILE_MASTER = 'PROFILE_MASTER';

/** The attribute whose editability the account's credential provider decides. */
const LOGIN_ATTRIBUTE = 'login';

/** `ACTIVE_DIRECTORY` → `Active Directory`; an unrecognized token still reads as prose. */
function humanizeSource(token: string): string {
  const words = token
    .split(/[_\s-]+/)
    .filter((word) => word !== '')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  return words.length > 0 ? words.join(' ') : token;
}

/** A locked verdict, with the mastering source attached when there is one. */
function locked(reason: LockReason, explanation: string, source?: string): AttributeEditability {
  return source === undefined
    ? { editable: false, reason, explanation }
    : { editable: false, reason, explanation, source };
}

/**
 * Every entry of a `oneOf` list projected to an option, or `undefined` if any entry does not
 * fit.
 */
function oneOfOptions(entries: readonly unknown[]): EditOption[] | undefined {
  const options: EditOption[] = [];
  for (const entry of entries) {
    if (entry === null || typeof entry !== 'object') return undefined;
    const record = entry as { const?: unknown; title?: unknown };
    if (typeof record.const !== 'string') return undefined;
    const label =
      typeof record.title === 'string' && record.title !== '' ? record.title : undefined;
    options.push({ value: record.const, label: label ?? String(record.const) });
  }
  return options.length > 0 ? options : undefined;
}

/**
 * Every entry of an `enum` list projected to an option, or `undefined` if any entry is not a
 * string.
 */
function enumOptions(entries: readonly unknown[]): EditOption[] | undefined {
  const options: EditOption[] = [];
  for (const entry of entries) {
    if (typeof entry !== 'string') return undefined;
    options.push({ value: entry, label: entry });
  }
  return options.length > 0 ? options : undefined;
}

/**
 * The choices for a string attribute, or `undefined` when it is free text.
 *
 * `oneOf` wins over `enum` because it is the labelled form: Okta emits both for
 * the same attribute, and only `oneOf` carries the human titles.
 */
function selectOptions(property: OktaUserSchemaProperty): EditOption[] | undefined {
  if (property.oneOf !== undefined) {
    const labelled = oneOfOptions(property.oneOf);
    if (labelled !== undefined) return labelled;
  }
  if (property.enum !== undefined) return enumOptions(property.enum);
  return undefined;
}

/**
 * Which control a schema property's `type` maps to, or `undefined` when this
 * panel does not edit that type.
 *
 * Exported because {@link module:sidepanel/components/users/profileDraft} must
 * coerce a draft string back through the *same* mapping the gate used to render
 * the control.
 *
 * @returns The control, or `undefined` for `array`, `object`, an absent type, or
 *   an unrecognized type string.
 */
export function editControlFor(
  property: OktaUserSchemaProperty | undefined,
): EditControl | undefined {
  if (property === undefined) return undefined;
  switch (property.type) {
    case 'string':
      return selectOptions(property) === undefined ? 'text' : 'select';
    case 'boolean':
      return 'checkbox';
    case 'number':
    case 'integer':
      return 'number';
    default:
      return undefined;
  }
}

/** The sentence for a `mutability` this panel will not write. */
function mutabilityLock(mutability: string): AttributeEditability {
  if (mutability === 'READ_ONLY') {
    return locked(
      'read-only',
      'Okta reports this attribute as read-only, so it is changed elsewhere.',
    );
  }
  if (mutability === 'WRITE_ONLY') {
    return locked(
      'write-only',
      'Okta accepts a value for this attribute but never returns one, so there is nothing here to edit against.',
    );
  }
  return locked(
    'read-only',
    'Okta reports a mutability this panel does not recognize, so the attribute is treated as read-only.',
  );
}

/**
 * Whether an external system masters this attribute **for this user**, or
 * `undefined` when Okta owns it. Every step that cannot complete the check falls
 * back to the lock.
 */
function masteringLock(
  property: OktaUserSchemaProperty,
  mastering: ProfileMastering | undefined,
): AttributeEditability | undefined {
  const type = property.master?.type;
  if (type === undefined || type === OKTA_MASTER) return undefined;

  // `OVERRIDE`, and any mode a future Okta release adds.
  if (type !== PROFILE_MASTER) {
    const source = humanizeSource(type);
    return locked(
      'externally-mastered',
      `An external system masters this attribute (${source}), so it is changed there rather than here.`,
      source,
    );
  }

  const sources = mastering?.profileSources;
  // The walk did not finish, so assume a source reaches this user.
  if (sources === undefined) {
    return locked(
      'externally-mastered',
      'A profile source outside Okta masters this attribute, so it is changed there rather than here.',
    );
  }

  // A completed walk that found no profile source: Okta owns the profile.
  if (sources.size === 0) return undefined;

  const names = [...sources.values()].filter((name) => name !== '');
  if (names.length === 0) {
    return locked(
      'externally-mastered',
      'A profile source outside Okta masters this attribute, so it is changed there rather than here.',
    );
  }

  if (names.length === 1) {
    return locked(
      'externally-mastered',
      `${names[0]} is this user's profile source, so this attribute is changed there rather than here.`,
      names[0],
    );
  }

  // Okta resolves several sources by an org-level priority order it does not
  // expose, so the sentence lists them all and the verdict carries no `source`.
  return locked(
    'externally-mastered',
    `This user is attached to more than one profile source (${names.join(', ')}), and Okta does not report which of them owns this attribute.`,
  );
}

/** The sentence for a type this panel has no control for. */
function typeLock(type: string | undefined): AttributeEditability {
  if (type === undefined || type === '') {
    return locked(
      'unsupported-type',
      "The org's schema does not say what type this attribute holds, so this panel does not edit it.",
    );
  }
  return locked('unsupported-type', `This panel does not edit ${type} attributes.`);
}

/**
 * Whether one attribute of one user may be edited here.
 *
 * The gates run in order and the first match wins:
 *
 * 1. A `system` attribute is not a profile attribute at all.
 * 2. An attribute the org's schema never described is never blind-written.
 * 3. **`login`** is a credential, so the account's `credentials.provider.type`
 *    decides it; an absent provider type locks it. The gate is additive: `login`
 *    still runs the gates below.
 * 4. `mutability`: anything that is not `READ_WRITE` locks.
 * 5. `master.type`: anything that is not {@link OKTA_MASTER} and not absent
 *    locks. A `PROFILE_MASTER` block is resolved per user and locks only when
 *    this user is attached to a profile source; without a complete `mastering`
 *    app list, it locks anyway.
 * 6. `type`: `string` (free text, or `select` when enumerated), `boolean`,
 *    `number`/`integer`; `array`/`object` need a repeater UI this panel lacks.
 *
 * @param user - The user being edited; read only for `credentials.provider`.
 * @param mastering - Omitting it is safe: it can only keep an attribute locked,
 *   never open one the schema locks.
 */
export function attributeEditability(
  attribute: AttributeDescriptor,
  user: OktaUser,
  mastering?: ProfileMastering,
): AttributeEditability {
  if (attribute.kind === 'system') {
    return locked(
      'system',
      'This is an account field rather than a profile attribute, so it is not edited here.',
    );
  }

  const property = attribute.property;
  if (property === undefined) {
    return locked(
      'not-in-schema',
      "The org's profile schema does not describe this attribute, so this panel will not write to it.",
    );
  }

  if (attribute.name === LOGIN_ATTRIBUTE) {
    const provider = user.credentials?.provider?.type;
    if (provider === undefined || provider === '') {
      return locked(
        'account-mastered',
        'This panel could not confirm that Okta masters this account, so the sign-in name is changed in the Okta console instead.',
      );
    }
    if (provider !== OKTA_MASTER) {
      const source = humanizeSource(provider);
      return locked(
        'account-mastered',
        `This account is mastered by ${source}, so the sign-in name is changed there rather than here.`,
        source,
      );
    }
  }

  if (property.mutability !== undefined && property.mutability !== 'READ_WRITE') {
    return mutabilityLock(property.mutability);
  }

  const mastered = masteringLock(property, mastering);
  if (mastered !== undefined) return mastered;

  const control = editControlFor(property);
  if (control === undefined) return typeLock(property.type);

  const options = control === 'select' ? selectOptions(property) : undefined;
  const required = Boolean(property.required);

  return options === undefined
    ? { editable: true, control, required }
    : { editable: true, control, options, required };
}
