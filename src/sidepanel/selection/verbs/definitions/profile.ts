/**
 * @module sidepanel/selection/verbs/definitions/profile
 * @description The bulk profile verb: set one profile attribute to one value
 * across every ticked user.
 *
 * This is the cohort case the basket exists for — everyone in Marketing whose
 * department becomes Advertising — and it is the first verb that writes to a
 * person rather than to a membership.
 *
 * ## Only attributes this client may actually write are offered
 *
 * Which attributes an org defines is a schema read, not a constant, so the
 * choices are resolved by {@link setUserProfileAttribute.prepareFields} rather
 * than hard-coded. Each candidate is judged by the same
 * `components/users/profileEditability` gate the single-user editor uses, so the
 * two surfaces cannot disagree about the same attribute — and an attribute that
 * gate locks is **omitted** from the list rather than offered and then rejected
 * (`docs/claims.md`).
 *
 * The gate is asked about a cohort, not about one person, so it is asked without
 * a user: no `credentials.provider`. That absence is deny-by-default there,
 * which is right here — `login` stays out, and a cohort cannot share one
 * sign-in name anyway.
 *
 * ## Mastering is asked per user, because that is the only true answer
 *
 * Okta stamps `master: { type: 'PROFILE_MASTER' }` on nearly every base
 * attribute a real org defines, and that gate only opens for a user **no
 * profile source reaches**. Asking it with no app list at all locks every one of
 * them, which left this verb with nothing to offer in any org that had not
 * opted out of the default.
 *
 * An org-wide answer was tried next — does *any* app here master profiles — and
 * is not good enough either. An org with one profile-source app still has most
 * of its users nowhere near it, and the org-wide answer withheld those
 * attributes for all of them. The single-user editor, asking per user, offered
 * the same attributes on the same people.
 *
 * So this asks what the editor asks: `getUserApps` per ticked user, through the
 * same `profileMastering` and the same `attributeEditability`. The two surfaces
 * cannot disagree about the same attribute on the same person, which is the
 * reason that gate is a shared module.
 *
 * An attribute is offered when it is writable on **at least one** ticked user,
 * and the row says so when that is not all of them. The users it is not writable
 * on are excluded from the run and counted in the confirm — left alone, never
 * written and rejected.
 *
 * Every attribute that gate calls editable is offered, whatever its type. The
 * *value* question is asked second and built from the attribute already picked,
 * so an enumerated attribute is answered by choosing one of its real values, a
 * numeric one by a numeric field, and a boolean by true or false — never by a
 * typed string that would be discovered to be wrong one rejected write at a
 * time. That is what `VerbField.refreshesFields` exists for.
 *
 * A boolean is offered as a two-option picker rather than a checkbox: a
 * checkbox has no state for *unanswered*, and a bulk write that defaulted
 * silently to `false` would change people nobody chose to change.
 *
 * The typed answer is turned back into the schema's own type by the same
 * `coerceDraftValue` the single-user editor uses, so the two surfaces cannot
 * write the same attribute as two different types.
 *
 * ## One read of the cohort, before the question is even asked
 *
 * Every ticked user's profile and app assignments are read once, as the dialog
 * opens, and parked in the run's `VerbContext.memo`. Everything after it is
 * local:
 *
 * - **the attribute list** states which attributes are writable on whom, and
 *   each attribute's spread across the cohort —
 *   the same `memberAnalytics` breakdown the group Insights tab draws — so the
 *   reader picks what to overwrite while looking at what is there;
 * - **trying another attribute** costs nothing, though it rebuilds the form;
 * - **the preflight** measures who actually changes from that same read. How
 *   many already hold the value is not a fact the basket holds and it decides
 *   the run's whole cost, since a user already holding it contributes **no
 *   write**.
 *
 * The read is deliberately not served from the entity cache: these values seed
 * the undo capture and decide which users the write skips, so they must be what
 * Okta said during this run.
 *
 * ## The cohort cap, and why it refuses rather than shrinks
 *
 * A run is undoable only insofar as its prior values were captured, and that
 * capture is bounded by `MAX_CAPTURED_COHORT` (`shared/undoManager`). A cohort
 * past it refuses whole — before a single request, since the size of the
 * selection settles it and reading a hundred profiles to confirm what is
 * already known would be spending on nothing. Writing un-undoably while
 * the history row offers an undo is the confidently-wrong claim this app exists
 * not to make; truncating to fit would be worse still.
 */
import {
  MAX_CAPTURED_COHORT,
  logBulkProfileUpdateAction,
  type BulkProfileChange,
} from '../../../../shared/undoManager';
import { createLogger } from '../../../../shared/utils/logger';
import {
  analyzeCohortRuleImpact,
  type CohortRuleImpact,
} from '../../../../shared/membership/cohortRuleImpact';
import type { RuleInventoryState } from '../../../../shared/membership/blastRadiusTypes';
import type { FormattedRule } from '../../../../shared/types';
import { pluralize, pluralNoun, type NounForms } from '../../../../shared/utils/plural';
import type { OktaUser } from '../../../../shared/types';
import type { OktaUserProfileSchema } from '../../../../shared/schemas/okta';
import { allProfileAttributes, toDisplay } from '../../../components/users/profileAttributes';
import {
  attributeEditability,
  profileMastering,
  type EditControl,
  type EditOption,
  type ProfileMastering,
} from '../../../components/users/profileEditability';
import {
  computeDimensionBreakdown,
  NONE_VALUE,
  type BreakdownRow,
} from '../../../components/members/memberAnalytics';
import { getOrFetch } from '../../../cache/entityCache';
import { cacheKeys } from '../../../cache/keys';
import { coerceDraftValue } from '../../../components/users/profileDraft';
import type { SelectionBasket } from '../../selectionStore';
import {
  VerbRefusal,
  type BasketVerb,
  type VerbContext,
  type VerbCost,
  type VerbField,
  type VerbOutcome,
  type VerbPreflight,
} from '../types';

const log = createLogger('BulkProfileVerb');

/** Irregular plurals used in this verb's stated facts. */
const USER: NounForms = { one: 'user', other: 'users' };

/** Field ids. The reader's answers arrive under these keys in `VerbContext.values`. */
const ATTRIBUTE_FIELD = 'attribute';
const VALUE_FIELD = 'value';

/** How many distinct prior values the confirm names before counting the rest. */
const OVERWRITE_SAMPLE = 3;

/**
 * How many named values an attribute's spread draws before the rest fold into
 * one tail. Six is what the group Insights spread uses, so the same attribute
 * reads the same way on both surfaces.
 */
const SPREAD_ROWS = 6;

/** The users ticked in a basket, in pick order. */
const pickedUsers = (basket: SelectionBasket) => basket.picked.filter((ref) => ref.kind === 'user');

/**
 * A user the run will change, with the value it is about to overwrite.
 */
interface ProfileTarget {
  /** Okta user id. */
  userId: string;
  /** Display name, as it read when ticked. */
  userName: string;
  /** The value the attribute holds now, stringified. */
  beforeDisplay: string;
  /** That same value, untouched, for the undo capture. */
  beforeRaw: unknown;
}

/** The preflight's findings, handed to `run` so it re-measures nothing. */
interface BulkProfilePayload {
  /** The attribute's bare Okta name. */
  attributeName: string;
  /** Its human label, as the schema gave it. */
  attributeLabel: string;
  /** The value every target will be set to, in the schema's own type. */
  newRaw: unknown;
  /** That same value as it reads — an enumerated attribute's label, not its code. */
  newDisplay: string;
  /** The users that will change, in basket order. */
  targets: ProfileTarget[];
  /** How many ticked users already hold the value, and so cost no write. */
  unchanged: number;
  /** How many ticked users could not be read, and are left alone. */
  unreadable: number;
}

/** Whether a payload is this verb's own. Narrows the opaque `VerbPreflight.payload`. */
function isBulkProfilePayload(value: unknown): value is BulkProfilePayload {
  if (typeof value !== 'object' || value === null) return false;
  const payload = value as BulkProfilePayload;
  return typeof payload.attributeName === 'string' && Array.isArray(payload.targets);
}

/**
 * The attribute this verb never offers, whatever the gate says.
 *
 * `login` is unique per person by definition, so "set it to this one value
 * across twelve users" is not a thing that can be done. The single-user editor
 * is where a sign-in name is changed, and it already offers it there.
 */
const NEVER_BULK_SET = 'login';

/** One attribute this client may write, with everything the value field needs. */
interface OfferableAttribute {
  /** The bare Okta name, and the attribute field's answer. */
  name: string;
  /** The human label, as the schema gave it. */
  label: string;
  /** Which control its value is answered with. */
  control: EditControl;
  /** Its allowed values, when the schema fixes them. */
  options?: readonly EditOption[];
  /** Ids of the ticked users this attribute may be written on, in basket order. */
  writable: readonly string[];
  /**
   * Why the rest are excluded, named by the system that owns them — e.g.
   * `Workday`. Absent when nothing external owns it for anyone, or when Okta
   * named no source.
   */
  ownedBy?: string;
}

/** What the org's schema offers this cohort, and what it withheld. */
interface AttributeOffer {
  /** Every attribute writable on at least one ticked user, in schema order. */
  offerable: OfferableAttribute[];
  /**
   * How many the schema defines that are writable on **no** ticked user — the
   * count the field states so an absence is never silent.
   */
  withheld: number;
  /** The systems that own the withheld ones, named. */
  owners: readonly string[];
}

/** The two answers a boolean attribute has, in the order they read. */
const BOOLEAN_OPTIONS: readonly EditOption[] = [
  { value: 'true', label: 'True' },
  { value: 'false', label: 'False' },
];

/**
 * Every profile attribute this client may write, judged **per ticked user**.
 *
 * Mastering is a per-user fact and this asks it as one, exactly as the
 * single-user editor does: the same `attributeEditability` gate, over the same
 * `profileMastering` built from the same `getUserApps` walk. The two surfaces
 * therefore cannot disagree about the same attribute on the same person — which
 * is the whole reason the gate is a shared module.
 *
 * An org-wide answer was tried first and is not good enough. Okta stamps
 * `master: { type: 'PROFILE_MASTER' }` on nearly every base attribute, and an
 * org with *any* profile-mastering app would have had all of them withheld —
 * including for the many users that app never touches.
 *
 * An attribute is offered when it is writable on **at least one** ticked user.
 * The ones it is not writable on are excluded from the run and counted, never
 * written and rejected.
 *
 * @param schema - The org's user-profile schema.
 * @param cohort - The ticked users and what was resolved about each.
 * @param order - Ticked user ids in basket order, so `writable` is too.
 * @returns The offerable attributes, and what mastering withheld entirely.
 */
function offerableAttributes(
  schema: OktaUserProfileSchema,
  cohort: CohortRead,
  order: readonly string[],
): AttributeOffer {
  const offerable: OfferableAttribute[] = [];
  const owners = new Set<string>();
  let withheld = 0;

  // The inventory is the same for every user in an org, so it is walked once
  // off any one of them; only the verdict is per user.
  const sample = order.map((id) => cohort.users.get(id)).find((user) => user !== undefined);
  if (!sample) return { offerable, withheld, owners: [] };

  for (const descriptor of allProfileAttributes(sample, schema)) {
    if (descriptor.name === NEVER_BULK_SET) continue;

    const writable: string[] = [];
    let control: EditControl | undefined;
    let options: readonly EditOption[] | undefined;
    const blockedBy = new Set<string>();

    for (const userId of order) {
      const user = cohort.users.get(userId);
      if (!user) continue;
      const verdict = attributeEditability(descriptor, user, cohort.mastering.get(userId));
      if (verdict.editable) {
        writable.push(userId);
        // Every user's schema-derived control is the same; the first answer is
        // the answer.
        control ??= verdict.control;
        options ??= verdict.options;
        continue;
      }
      if (verdict.reason === 'externally-mastered' && verdict.source) blockedBy.add(verdict.source);
    }

    if (writable.length === 0 || control === undefined) {
      // Only a mastered absence is counted and named: a read-only or
      // unsupported-type attribute is not something a different org
      // configuration would have let this reader write.
      if (blockedBy.size > 0 || writable.length === 0) {
        if (blockedBy.size > 0) {
          withheld += 1;
          for (const owner of blockedBy) owners.add(owner);
        }
      }
      continue;
    }

    const owner = [...blockedBy][0];
    offerable.push({
      name: descriptor.name,
      label: descriptor.label,
      control,
      writable,
      ...(options === undefined ? {} : { options }),
      ...(owner === undefined ? {} : { ownedBy: owner }),
    });
  }

  return { offerable, withheld, owners: [...owners] };
}

/**
 * What the attribute list says beneath itself: how to read a row, and what is
 * missing from the list and why.
 *
 * An absence is stated rather than left to be noticed. A reader who knows this
 * org defines `costCenter` and cannot find it is owed the reason, and the reason
 * is not a fault — it is that something else owns it for these people.
 */
function withheldHelp(offer: AttributeOffer): string {
  const lead = 'Each attribute shows what these users hold for it now.';
  if (offer.withheld === 0) return lead;

  const owned = offer.owners.length > 0 ? ` (${offer.owners.join(', ')})` : '';
  const noun = pluralNoun(offer.withheld, 'attribute');
  const isAre = offer.withheld === 1 ? 'is' : 'are';
  const itThem = offer.withheld === 1 ? 'it' : 'them';
  return `${lead} ${offer.withheld.toLocaleString()} more ${noun} ${isAre} not listed: a profile source outside Okta${owned} owns ${itThem} for every selected user, so ${itThem} ${isAre} changed there.`;
}

/** The sentence for a cohort nothing can be set on, naming which gate closed. */
function nothingOfferedMessage(offer: AttributeOffer): string {
  if (offer.withheld === 0) {
    return 'This org defines no profile attribute that Okta reports as writable, so there is nothing this verb could set.';
  }
  const names = offer.owners.join(', ');
  const owned = names === '' ? 'a profile source outside Okta' : names;
  return `Every profile attribute this org defines is mastered outside Okta (${owned}) for every selected user, so it is changed there rather than here.`;
}

/** Where the cohort read is parked for the rest of the run. */
const COHORT_KEY = 'bulk-profile:cohort';

/** Where the schema read is parked for the rest of the run. */
const SCHEMA_KEY = 'bulk-profile:schema';

/** Where the org's group-rule inventory is parked for the rest of the run. */
const RULES_KEY = 'bulk-profile:rules';

/**
 * The org's group-rule inventory — read **once** per run, and cache-first.
 *
 * This is what makes the confirm able to say whether the write moves anyone
 * between groups. `ensureGroupRulesLoaded` serves `RulesCache` when it is warm
 * and otherwise walks `GET /api/v1/groups/rules` once for the whole org, which
 * is the walk the verb's `cost` names.
 *
 * A failed read comes back `unavailable` rather than as an empty inventory: "we
 * could not look" and "we looked and no rule reads this attribute" are different
 * facts, and only one of them is a reason to proceed quietly (`docs/claims.md`).
 */
async function readRuleInventory(context: VerbContext): Promise<RuleInventoryState> {
  const parked = context.memo.get(RULES_KEY);
  if (parked) return parked as RuleInventoryState;

  const rules = await context.api.ensureGroupRulesLoaded();
  const state: RuleInventoryState =
    rules === null ? { status: 'unavailable' } : { status: 'available', rules };
  context.memo.set(RULES_KEY, state);
  return state;
}

/**
 * The org's profile schema — read **once** per run.
 *
 * It is asked twice: once to build the attribute list, and again at measure
 * time, because the confirm is about to quote what an attribute costs and an
 * attribute the org no longer lets this client write is a refusal rather than a
 * cost. `getUserProfileSchema` does not cache, so the second ask would otherwise
 * spend a second request the verb's quoted cost does not include.
 */
async function readSchema(context: VerbContext): Promise<OktaUserProfileSchema | null> {
  const parked = context.memo.get(SCHEMA_KEY);
  if (parked) return parked as OktaUserProfileSchema;

  const schema = await context.api.getUserProfileSchema();
  // A schema that could not be read is not parked: the next stage should ask
  // again rather than inherit a failure that may have been transient.
  if (schema) context.memo.set(SCHEMA_KEY, schema);
  return schema;
}

/** Every ticked user as Okta returned them, plus what owns each one's profile. */
interface CohortRead {
  /** User id → the validated user. Missing for a user that could not be read. */
  users: Map<string, OktaUser>;
  /**
   * User id → the profile sources attached to that user, as
   * `profileMastering` builds them for the single-user editor. A user whose app
   * walk did not finish maps to `{}`, which keeps every `PROFILE_MASTER`
   * attribute locked for them — an incomplete list cannot prove an absence.
   */
  mastering: Map<string, ProfileMastering>;
  /** Ids Okta would not return, which the run leaves alone. */
  unreadable: string[];
}

/** Whether a memo entry is this verb's cohort read. Narrows the opaque store. */
function isCohortRead(value: unknown): value is CohortRead {
  return value instanceof Object && 'users' in value && (value as CohortRead).users instanceof Map;
}

/**
 * Every ticked user's current profile — read **once** per run.
 *
 * The read is the verb's whole cost, and three stages want it: the attribute
 * list, to state each attribute's spread; the re-composed value question, on
 * every attribute the reader tries; and the preflight, to measure who actually
 * changes. Parked in {@link VerbContext.memo}, so it is spent once rather than
 * once per stage — and read fresh each run rather than served from a cache
 * another surface filled, because these values seed the undo capture.
 *
 * @throws {@link VerbRefusal} when the reader cancels the read, since a cohort
 *   only part-read is not one any spread or count could describe.
 */
async function readCohort(
  context: VerbContext,
  users: readonly { id: string }[],
): Promise<CohortRead> {
  const parked = context.memo.get(COHORT_KEY);
  if (isCohortRead(parked)) return parked;

  const read: CohortRead = { users: new Map(), unreadable: [], mastering: new Map() };
  const outcome = await context.api.runOperation(
    'Read current profile values',
    [...users],
    async (user) => {
      // Both halves of one user's answer, together: the profile decides what
      // changes, and the app list decides whether this client may change it.
      // Asked in one pass so the cohort is walked once, not twice.
      const [live, apps] = await Promise.all([
        context.api.getUserRaw(user.id),
        getOrFetch(cacheKeys.userApps(user.id), () => context.api.getUserApps(user.id)),
      ]);
      read.mastering.set(user.id, profileMastering(apps.apps, apps.complete));
      if (!live) {
        read.unreadable.push(user.id);
        return;
      }
      read.users.set(user.id, live);
    },
    {
      message: (progress) => `Reading current values (${progress.completed}/${progress.total})`,
      plan: { endpoint: '/api/v1/users', method: 'GET' },
    },
  );

  if (outcome.cancelled) {
    throw new VerbRefusal(
      'nothing-to-do',
      'The read was cancelled, so nothing was measured and nothing has been changed.',
    );
  }

  context.memo.set(COHORT_KEY, read);
  return read;
}

/** How many named values an attribute holds across the cohort, and how many hold none. */
function spreadSummary(rows: readonly BreakdownRow[]): string {
  const empty = rows.find((row) => row.value === NONE_VALUE)?.count ?? 0;
  const values = rows.filter((row) => row.value !== NONE_VALUE).length;
  if (values === 0) return `no value on any of these ${pluralNoun(2, 'user')}`;
  const named = `${values.toLocaleString()} ${pluralNoun(values, 'value')}`;
  return empty === 0 ? named : `${named} · ${empty.toLocaleString()} empty`;
}

/**
 * The attribute question: one row per writable attribute, each carrying what the
 * ticked users hold for it now.
 *
 * The spread is why this is a list and not a dropdown. Which attribute to
 * overwrite across a cohort is a decision about the values already there — that
 * eleven of twelve users share a department and one is blank is the fact the
 * reader is choosing on, and a picker showing labels alone would hide it.
 */
function attributeField(
  offer: AttributeOffer,
  members: readonly OktaUser[],
  help: string,
): VerbField {
  return {
    id: ATTRIBUTE_FIELD,
    label: 'Attribute',
    optionLayout: 'list',
    options: offer.offerable.map((attribute) => {
      // Uncapped first, so the value and empty counts are the real ones; the
      // rows drawn are the capped set, with the rest folded into one tail.
      const all = computeDimensionBreakdown([...members], attribute.name);
      // An attribute writable on only some of them says so here rather than at
      // the confirm: which users a run will skip is part of choosing it.
      const partial =
        attribute.writable.length < members.length
          ? ` · writable on ${attribute.writable.length.toLocaleString()} of ${members.length.toLocaleString()}`
          : '';
      return {
        value: attribute.name,
        label: attribute.label,
        summary: `${spreadSummary(all)}${partial}`,
        distribution: computeDimensionBreakdown([...members], attribute.name, SPREAD_ROWS),
      };
    }),
    // The value question is built from this answer, so picking one rebuilds
    // the form rather than leaving a free-text box under an enumerated
    // attribute.
    refreshesFields: true,
    help,
  };
}

/** The value field for one attribute — the question its type actually asks. */
function valueField(attribute: OfferableAttribute, members: readonly OktaUser[]): VerbField {
  const shared = {
    id: VALUE_FIELD,
    label: `New ${attribute.label}`,
    help: 'Every ticked user gets this exact value. Clearing an attribute is not offered here: a blank field would be indistinguishable from an unfinished one.',
    // What the answer is being chosen against, stated where it is answered.
    distribution: computeDimensionBreakdown([...members], attribute.name, SPREAD_ROWS),
  };

  switch (attribute.control) {
    case 'select':
      return { ...shared, options: attribute.options ?? [] };
    case 'checkbox':
      return { ...shared, options: BOOLEAN_OPTIONS };
    case 'number':
      return { ...shared, control: 'number', placeholder: 'A number' };
    case 'text':
      return { ...shared, placeholder: 'The value every ticked user will hold' };
  }
}

/** What the reader's answer reads as once written — the option's label, or the text itself. */
function answerDisplay(attribute: OfferableAttribute, answer: string): string {
  const options = attribute.control === 'checkbox' ? BOOLEAN_OPTIONS : attribute.options;
  return options?.find((option) => option.value === answer)?.label ?? answer;
}

/**
 * Why a cohort past the capture cap refuses, whether that is found before the
 * read (from its size) or after it (from the count that would actually change).
 *
 * @param count - How many users the refusal is about.
 */
function overCaptureMessage(count: number): string {
  return `This would change ${count.toLocaleString()} users, past the ${MAX_CAPTURED_COHORT.toLocaleString()} whose previous values one change can record. Nothing has been changed. Past that, the change could not be undone, and an undo this panel cannot honour is not one it will offer. Narrow the selection and try again.`;
}

/** A preflight that authorises nothing, carrying the reason it refused. */
function refuse(
  code: 'nothing-to-do' | 'over-capture-cohort' | 'invalid-value',
  message: string,
  lines: readonly string[] = [],
): VerbPreflight {
  return { cost: { requests: 0, writes: 0 }, items: 0, lines, refusal: { code, message } };
}

/**
 * A rule's target groups, named from the inventory the impact was computed
 * against. Ids where the formatter had no name for them — never invented.
 */
function targetGroupLabel(
  rules: RuleInventoryState,
  targetGroupIds: readonly string[],
): string | undefined {
  if (targetGroupIds.length === 0 || rules.status !== 'available') return undefined;
  const byId = new Map<string, string>();
  for (const rule of rules.rules as readonly FormattedRule[]) {
    const names = rule.groupNames ?? [];
    (rule.groupIds ?? []).forEach((id, index) => {
      const name = names[index] ?? rule.allGroupNamesMap?.[id];
      if (name) byId.set(id, name);
    });
  }
  return targetGroupIds.map((id) => byId.get(id) ?? id).join(', ');
}

/**
 * What the write does to rule-driven membership, as the confirm's own lines.
 *
 * **A rule is named only when its answer moves.** One that reads the attribute
 * and answers the same way either side of the write places nobody differently,
 * and listing it would train the reader to skim the one line here that matters.
 *
 * What cannot be answered is said, not dropped: a condition asking about group
 * membership needs each user's full group list, which this verb does not buy.
 */
function ruleImpactLines(impact: CohortRuleImpact, rules: RuleInventoryState): string[] {
  if (impact.status === 'not-computed') {
    // Only reportable when an attempt actually failed. `rules-unresolved` means
    // nobody asked, which on this path cannot happen — the preflight always asks.
    return impact.reason === 'rules-unavailable'
      ? [
          "The org's group rules could not be read, so whether this changes anyone's group membership was not checked",
        ]
      : [];
  }

  const lines: string[] = [];
  for (const flip of impact.flips) {
    const into = targetGroupLabel(rules, flip.targetGroupIds);
    if (flip.transition === 'starts-matching') {
      lines.push(
        into === undefined
          ? `${pluralize(flip.userCount, USER)} would start matching ${flip.ruleName}`
          : `${pluralize(flip.userCount, USER)} would start matching ${flip.ruleName}, which adds them to ${into}`,
      );
    } else {
      lines.push(
        into === undefined
          ? `${pluralize(flip.userCount, USER)} would stop matching ${flip.ruleName}, so Okta drops the membership it was keeping`
          : `${pluralize(flip.userCount, USER)} would stop matching ${flip.ruleName}, so Okta drops them from ${into}`,
      );
    }
  }

  if (impact.undetermined.length > 0) {
    const names = impact.undetermined.map((entry) => entry.ruleName).join(', ');
    const count = impact.undetermined.length;
    lines.push(
      `${count === 1 ? 'One rule reads' : `${count} rules read`} this attribute and could not be checked here (${names}): answering ${count === 1 ? 'it' : 'them'} needs each user's full group list, which this change does not read`,
    );
  }

  return lines;
}

/** `Marketing (7), Sales (5), and 2 other values (3 users)` — what the run overwrites. */
function overwriteLine(targets: readonly ProfileTarget[]): string {
  const counts = new Map<string, number>();
  for (const target of targets) {
    counts.set(target.beforeDisplay, (counts.get(target.beforeDisplay) ?? 0) + 1);
  }

  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const named = ranked
    .slice(0, OVERWRITE_SAMPLE)
    .map(([value, count]) => `${value === '' ? '(empty)' : value} (${count})`);

  const rest = ranked.slice(OVERWRITE_SAMPLE);
  if (rest.length === 0) return `Overwrites ${named.join(', ')}`;

  const restUsers = rest.reduce((sum, [, count]) => sum + count, 0);
  return `Overwrites ${named.join(', ')}, and ${rest.length} other ${pluralNoun(rest.length, 'value')} held by ${pluralize(restUsers, USER)}`;
}

/**
 * Set one profile attribute to one value across every ticked user.
 *
 * Undoable, within the capture cap: the prior values are recorded as a
 * `BULK_UPDATE_USER_PROFILE` entry, and `hooks/useUndoAction` puts them back as
 * a fresh, drift-checked forward write.
 */
export const setUserProfileAttribute: BasketVerb = {
  id: 'bulk-update-user-profile',
  label: 'Set a profile attribute',
  title: 'Set one profile attribute on these users',
  path: 'write',
  write: { effect: 'changes', records: 'BULK_UPDATE_USER_PROFILE' },
  needs: ['user'],

  /**
   * What reaching the confirm costs: the org schema read that lists the
   * attributes, one current-value read per ticked user, the second schema read
   * the preflight makes to re-check the chosen attribute against the org before
   * quoting anything, and the org-wide group-rule listing the preflight reads to
   * say whether the write moves anyone between groups. The run's own cost is
   * measured, and quoted by {@link VerbPreflight.cost}.
   */
  cost(basket: SelectionBasket): VerbCost {
    // The schema read, one current-value read per ticked user, and one
    // app-assignment walk per ticked user — the walk that says which of them a
    // profile source outside Okta reaches, and so which of them this client may
    // write. Exact arithmetic over the basket: both scale with the ticks, and
    // neither is conditional on what the org turns out to contain.
    return {
      requests: pickedUsers(basket).length + 1,
      walks: [
        { count: pickedUsers(basket).length, kind: 'app-assignment' },
        // The org's group-rule listing, which the preflight reads to say whether
        // this write moves anyone between groups. One walk for the whole org
        // however large the cohort, and none at all when `RulesCache` is warm —
        // quoted unconditionally because `cost` is synchronous and cannot ask
        // the cache. Generous rather than exact, in the direction that never
        // surprises a reader with spend they did not agree to (D-147).
        { count: 1, kind: 'group-rule' },
      ],
      writes: 0,
    };
  },

  async prepareFields(context: VerbContext): Promise<readonly VerbField[]> {
    const users = pickedUsers(context.basket);

    // Refused before a single request. A cohort past the capture cap cannot be
    // run whatever it is set to, so reading a hundred profiles to discover that
    // would be spending on an answer already known.
    if (users.length > MAX_CAPTURED_COHORT) {
      throw new VerbRefusal('over-capture-cohort', overCaptureMessage(users.length));
    }

    const schema = await readSchema(context);
    if (!schema) {
      throw new VerbRefusal(
        'nothing-to-do',
        "The org's profile schema could not be read, so there is no list of attributes to choose from.",
      );
    }

    // The cohort comes first now: which attributes are writable is decided per
    // user, so the list cannot be built before the users are in hand.
    const cohort = await readCohort(context, users);
    if (cohort.users.size === 0) {
      throw new VerbRefusal(
        'nothing-to-do',
        `Okta returned none of the ${pluralize(users.length, USER)} selected, so there is nothing to read a value from and nothing to set.`,
      );
    }

    const order = users.map((user) => user.id);
    const offer = offerableAttributes(schema, cohort, order);
    if (offer.offerable.length === 0) {
      throw new VerbRefusal('nothing-to-do', nothingOfferedMessage(offer));
    }

    const members = [...cohort.users.values()];

    // The value question cannot be asked before the attribute is, because which
    // question it is depends on the answer: a set of choices, a number, or free
    // text. Until then there is one field, not two with one of them guessed.
    const picked = offer.offerable.find(
      (option) => option.name === context.values[ATTRIBUTE_FIELD],
    );
    const attribute = attributeField(offer, members, withheldHelp(offer));
    return picked ? [attribute, valueField(picked, members)] : [attribute];
  },

  async preflight(context: VerbContext): Promise<VerbPreflight> {
    const attributeName = context.values[ATTRIBUTE_FIELD] ?? '';
    const answer = context.values[VALUE_FIELD] ?? '';
    const users = pickedUsers(context.basket);

    // Re-asked at measure time rather than trusted from the compose step: the
    // confirm is about to quote what this attribute costs, and an attribute the
    // org no longer lets this client write is not a cost, it is a refusal. The
    // ask is free — both answers were parked by the compose step.
    const [schema, cohort, ruleInventory] = await Promise.all([
      readSchema(context),
      readCohort(context, users),
      readRuleInventory(context),
    ]);
    const offered = schema
      ? offerableAttributes(
          schema,
          cohort,
          users.map((user) => user.id),
        ).offerable.find((option) => option.name === attributeName)
      : undefined;
    if (!offered) {
      return refuse(
        'nothing-to-do',
        `The org's profile schema no longer offers ${attributeName} as an attribute this app may write, so nothing was measured and nothing will be changed.`,
      );
    }

    // The typed answer becomes the schema's own type here, through the mapping
    // the single-user editor uses, so the two surfaces cannot write the same
    // attribute as two different types. A field the reader could not have
    // answered wrongly still gets checked: the control narrows what is easy to
    // type, it does not make a bad value impossible.
    const coerced = coerceDraftValue(answer, offered.control);
    if (!coerced.ok) {
      return refuse(
        'invalid-value',
        `${coerced.error} Nothing has been measured and nothing will be changed.`,
      );
    }
    const newRaw = coerced.value;
    const newDisplay = answerDisplay(offered, answer);

    const allowed = offered.control === 'checkbox' ? BOOLEAN_OPTIONS : offered.options;
    if (allowed !== undefined && !allowed.some((option) => option.value === answer)) {
      return refuse(
        'invalid-value',
        `${offered.label} accepts only the values the org defines for it, and that is not one of them. Nothing has been measured and nothing will be changed.`,
      );
    }

    // No read here: the compose step spent it, and this measures against what it
    // brought back. Re-reading would double the verb's whole cost to re-derive
    // values that have not been given a chance to change — the reader has been
    // looking at a dialog since.
    const ordered: ProfileTarget[] = [];
    let unchanged = 0;

    // Whose profile this client may write *this* attribute on. A user a profile
    // source owns is left alone rather than written and rejected, and is counted
    // so the confirm can say so (`docs/claims.md`).
    const writable = new Set(offered.writable);
    const owned = users.filter(
      (user) => cohort.users.has(user.id) && !writable.has(user.id),
    ).length;

    // Basket order, not completion order: a list that reshuffles with network
    // timing is a different list every time the reader opens it.
    for (const user of users) {
      const live = cohort.users.get(user.id);
      if (!live || !writable.has(user.id)) continue;
      const beforeRaw = live.profile?.[attributeName];
      // Compared as the schema's types, not as display strings: `42` and `'42'`
      // read alike and are not alike, and an attribute whose label differs from
      // its stored code would otherwise never look settled.
      if (beforeRaw === newRaw) {
        unchanged += 1;
        continue;
      }
      ordered.push({
        userId: user.id,
        userName: user.name,
        beforeDisplay: toDisplay(beforeRaw),
        beforeRaw,
      });
    }
    const unreadable = cohort.unreadable;

    const lines: string[] = [];
    if (ordered.length > 0) {
      lines.push(
        `${ordered.length.toLocaleString()} of ${users.length.toLocaleString()} ${pluralNoun(users.length, USER)} will have ${offered.label} set to ${newDisplay}`,
      );
      lines.push(overwriteLine(ordered));
    }
    if (unchanged > 0) {
      lines.push(
        `${pluralize(unchanged, USER)} already ${unchanged === 1 ? 'holds' : 'hold'} that value, and ${unchanged === 1 ? 'costs' : 'cost'} no write`,
      );
    }
    if (owned > 0) {
      const by = offered.ownedBy === undefined ? 'a profile source outside Okta' : offered.ownedBy;
      lines.push(
        `${pluralize(owned, USER)} ${owned === 1 ? 'is' : 'are'} mastered by ${by} for ${offered.label}, and will be left alone`,
      );
    }
    if (unreadable.length > 0) {
      lines.push(`${pluralize(unreadable.length, USER)} could not be read, and will be left alone`);
    }

    /*
      What this does to group membership, measured against the users the run
      actually changes — never the whole selection, since a user already holding
      the value is not written to and so cannot be moved by the write.

      `docs/product.md` and `docs/features-plan.md` both require that an
      attribute a feeding rule reads is never written without naming the rule and
      the membership change. This is that line.
    */
    lines.push(
      ...ruleImpactLines(
        analyzeCohortRuleImpact({
          attributeName,
          newValue: newRaw,
          targets: ordered
            .map((target) => cohort.users.get(target.userId))
            .filter((user): user is OktaUser => user !== undefined),
          rules: ruleInventory,
        }),
        ruleInventory,
      ),
    );

    if (ordered.length === 0) {
      return refuse(
        'nothing-to-do',
        unchanged > 0 && unchanged + owned + unreadable.length === users.length && owned === 0
          ? `Every selected user already holds that value for ${offered.label}, so there is nothing to write.`
          : `No selected user would change, so there is nothing to write.`,
        lines,
      );
    }

    if (ordered.length > MAX_CAPTURED_COHORT) {
      // Not `over-write-cap`: this run is inside the write cap and is refused
      // because of what can be *kept*, not what can be changed. The two caps
      // bound different things, so they answer with different codes.
      return refuse('over-capture-cohort', overCaptureMessage(ordered.length), lines);
    }

    return {
      cost: { requests: ordered.length, writes: ordered.length },
      items: ordered.length,
      lines,
      // Scoped by the measurement: the attribute and how many users it writes.
      confirm: {
        title: `Set ${offered.label} on ${pluralize(ordered.length, USER)}`,
        label: `Set on ${pluralize(ordered.length, USER)}`,
      },
      payload: {
        attributeName,
        attributeLabel: offered.label,
        newRaw,
        newDisplay,
        targets: ordered,
        unchanged,
        unreadable: unreadable.length,
      } satisfies BulkProfilePayload,
    };
  },

  async run(context: VerbContext, preflight?: VerbPreflight): Promise<VerbOutcome> {
    const payload = preflight?.payload;
    if (!isBulkProfilePayload(payload)) {
      // The runner always preflights a write verb, so this is a broken client
      // rather than a state a reader can reach.
      throw new Error('bulk-update-user-profile was run without its preflight');
    }

    const { attributeName, attributeLabel, newRaw, newDisplay, targets } = payload;
    if (targets.length === 0) {
      return { status: 'nothing-to-do', summary: 'No ticked user would change.' };
    }

    /** Per-user outcome, in the run's own vocabulary: the code, not the sentence. */
    const results = new Map<string, 'set' | 'rejected' | 'unconfirmed'>();
    const saved: BulkProfileChange[] = [];
    const unconfirmed: string[] = [];
    let done = 0;

    await context.api.runOperation(
      'Set profile attribute',
      [...targets],
      async (target) => {
        const result = await context.api.updateUserProfile(target.userId, {
          [attributeName]: newRaw,
        });
        done += 1;
        context.report(`Setting ${attributeLabel} (${done}/${targets.length})`);

        if (result.kind === 'saved') {
          results.set(target.userId, 'set');
          saved.push({
            userId: target.userId,
            beforeRaw: target.beforeRaw,
            beforeDisplay: target.beforeDisplay,
          });
          return;
        }
        if (result.kind === 'unknown') {
          results.set(target.userId, 'unconfirmed');
          unconfirmed.push(target.userId);
          return;
        }
        results.set(target.userId, 'rejected');
      },
      {
        message: (progress) =>
          `Setting ${attributeLabel} (${progress.completed}/${progress.total})`,
        plan: { endpoint: '/api/v1/users', method: 'POST' },
      },
    );

    const rejected = targets.length - saved.length - unconfirmed.length;

    // The history entry covers the confirmed writes and names the unconfirmed
    // ones. An unconfirmed write is not offered an undo: whether it applied is
    // not a thing this app knows, and putting a value back that was never set
    // would change something nobody chose to change.
    if (saved.length + unconfirmed.length > 0) {
      try {
        await logBulkProfileUpdateAction(attributeName, attributeLabel, newDisplay, saved, {
          unconfirmedUserIds: unconfirmed,
          status: unconfirmed.length > 0 ? 'partial' : 'completed',
        });
      } catch {
        // Counts only: an attribute value must never reach the log.
        log.error('Could not record the undo entry for a bulk profile run', {
          saved: saved.length,
          unconfirmed: unconfirmed.length,
        });
      }
    }

    const sentences = [`Set ${attributeLabel} on ${pluralize(saved.length, USER)}.`];
    if (rejected > 0) {
      sentences.push(
        `Okta rejected ${pluralize(rejected, USER)}, who still hold their previous value.`,
      );
    }
    if (unconfirmed.length > 0) {
      sentences.push(
        `${pluralize(unconfirmed.length, USER)} could not be confirmed and may or may not have been set — reload them to check. Those are not covered by the undo entry.`,
      );
    }

    return {
      status: rejected === 0 && unconfirmed.length === 0 ? 'done' : 'partly-done',
      summary: sentences.join(' '),
      detail: {
        filenameStem: 'profile-attribute-set',
        headers: ['User', 'User ID', 'Outcome', 'Previous value', 'New value'],
        rows: targets.map((target) => [
          target.userName,
          target.userId,
          results.get(target.userId) ?? 'not attempted',
          target.beforeDisplay,
          newDisplay,
        ]),
      },
    };
  },
};

export default setUserProfileAttribute;
