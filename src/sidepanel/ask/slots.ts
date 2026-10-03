/**
 * @module sidepanel/ask/slots
 * @description The typed holes an Ask sentence is completed with, and the one
 * map that holds them across every verb.
 *
 * Slots are **shared, not per verb**: switching from Compare to Access keeps the
 * user already in `u1`, because the reader picked that person, not that verb.
 * Each slot id has exactly one kind ({@link SLOT_KIND}), so a value can only
 * ever land in a hole shaped for it.
 *
 * Pure: no React, no API.
 */

/** The entity kinds an Ask slot can hold. Rules and policies are never asked about by slot. */
export type EntityKind = 'user' | 'group' | 'app';

/** A reference to one Okta entity: what a filled slot carries. */
export interface EntityRef {
  /** Which kind of entity. */
  kind: EntityKind;
  /** Okta id — the identity of the reference. */
  id: string;
  /** Display name, as it read when picked. */
  name: string;
}

/**
 * `attribute = value` over the user profile. Equality only: it is the one
 * operator Okta's `search=` expresses exactly, so every count drawn from it is a
 * count, not an estimate.
 */
export interface AttrPredicate {
  /** Profile attribute key, as the profile schema names it (`department`). */
  attr: string;
  /** The operator. Only `eq` exists. */
  op: 'eq';
  /** The value compared against, exactly as entered or tapped. */
  value: string;
}

/** What a slot is shaped to hold. */
export type SlotKind = EntityKind | 'attrPredicate';

/**
 * The slot ids a grammar can name. `app` is Compare's optional narrowing app;
 * `tgt` is Access's target app — two holes, because "compare on Salesforce" and
 * "can they reach Salesforce" are different questions about the same kind.
 */
export type SlotId = 'u1' | 'u2' | 'app' | 'tgt' | 'grp' | 'pred';

/** The kind each slot id holds. */
export const SLOT_KIND: Readonly<Record<SlotId, SlotKind>> = {
  u1: 'user',
  u2: 'user',
  app: 'app',
  tgt: 'app',
  grp: 'group',
  pred: 'attrPredicate',
};

/**
 * The longest name, attribute or value a slot may hold. Longer is not a value
 * this panel wrote or a reader typed, so a picker refuses it and a stored
 * question carrying one is dropped.
 */
export const MAX_SLOT_TEXT = 512;

/**
 * The shape of an Okta attribute name. A predicate's key is interpolated into a
 * search expression, so anything else — a space, a quote, a parenthesis — is
 * refused rather than escaped.
 */
export const ATTRIBUTE_KEY = /^[A-Za-z][A-Za-z0-9_]*$/;

/** A control character: never typed into a value, and unsafe to hand Okta's search parser. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTER = /[\u0000-\u001F\u007F]/;

/** Why a predicate's value cannot be used, or `null` when it can. A code; the sentence is copy. */
export function valueProblem(value: string): 'empty' | 'too-long' | 'control-character' | null {
  if (value.length === 0) return 'empty';
  if (value.length > MAX_SLOT_TEXT) return 'too-long';
  return CONTROL_CHARACTER.test(value) ? 'control-character' : null;
}

/**
 * Whether a predicate is one a reader could have entered: an attribute-shaped
 * key and a non-empty value, both within {@link MAX_SLOT_TEXT}, with no control
 * characters. Whether the org defines the attribute is the schema's question.
 */
export function isWellFormedPredicate(predicate: AttrPredicate): boolean {
  return (
    predicate.attr.length <= MAX_SLOT_TEXT &&
    ATTRIBUTE_KEY.test(predicate.attr) &&
    valueProblem(predicate.value) === null
  );
}

/** Any filled slot's value. */
export type SlotValue = EntityRef | AttrPredicate;

/** The shared slot map: every hole filled so far, whichever verb filled it. */
export interface SlotMap {
  /** First user. */
  u1?: EntityRef;
  /** Second user. */
  u2?: EntityRef;
  /** Compare's narrowing app. */
  app?: EntityRef;
  /** Access's target app. */
  tgt?: EntityRef;
  /** A group. */
  grp?: EntityRef;
  /** An `attribute = value` predicate. */
  pred?: AttrPredicate;
}

/** Whether a value is an {@link AttrPredicate}. */
export function isAttrPredicate(value: SlotValue): value is AttrPredicate {
  return 'attr' in value;
}

/** Whether a value is an {@link EntityRef}. */
export function isEntityRef(value: SlotValue): value is EntityRef {
  return 'kind' in value;
}

/**
 * Whether a value fits a slot — the only gate between a picked value and the
 * map, so a group can never be filed under `u1`.
 *
 * @param slot - The hole being filled.
 * @param value - The candidate.
 * @returns `true` when the value's kind is the slot's kind.
 */
export function fitsSlot(slot: SlotId, value: SlotValue): boolean {
  const kind = SLOT_KIND[slot];
  return kind === 'attrPredicate'
    ? isAttrPredicate(value)
    : isEntityRef(value) && value.kind === kind;
}

/**
 * Whether two slot values name the same thing: same entity by kind and id, or
 * the same predicate. A renamed entity is still the same entity.
 */
export function sameValue(a: SlotValue, b: SlotValue): boolean {
  if (isEntityRef(a) && isEntityRef(b)) return a.kind === b.kind && a.id === b.id;
  if (isAttrPredicate(a) && isAttrPredicate(b)) {
    return a.attr === b.attr && a.op === b.op && a.value === b.value;
  }
  return false;
}

/**
 * Write one value into a map without the per-id typing getting in the way.
 * Callers check {@link fitsSlot} first; this only assigns.
 */
export function withSlot(slots: SlotMap, slot: SlotId, value: SlotValue | undefined): SlotMap {
  const next: Record<string, SlotValue | undefined> = { ...slots };
  if (value === undefined) delete next[slot];
  else next[slot] = value;
  return next as SlotMap;
}
