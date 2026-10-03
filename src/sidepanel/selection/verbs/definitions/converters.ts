/**
 * @module sidepanel/selection/verbs/definitions/converters
 * @description The four converters — the verbs that spend the basket on
 * **itself**, walking one relationship and ticking whatever it lands on.
 *
 * A cohort is rarely the thing an admin can name directly. What they can name is
 * a neighbour of it: the groups whose members they mean, the rules that feed
 * those groups, the groups a rule consults before it decides. Each converter
 * here is one hop along that graph, expressed as *object then effect* so the
 * reader chooses a relationship rather than a mechanism.
 *
 * ## Additive by construction, and the tests pin it
 *
 * {@link VerbContext} hands a verb `addMany` and nothing else, so a converter
 * cannot untick what it read: the ticked groups survive their own conversion and
 * the reader can convert twice, or along two relationships, without reassembling
 * anything. Nothing here clears, replaces, or re-dates an entry.
 *
 * ## What each hop costs, and why the numbers are the shape they are
 *
 * Every converter quotes its cost as arithmetic over the basket, before a
 * request is spent:
 *
 * | Verb | Requests |
 * | --- | --- |
 * | {@link groupMembersToUsers} | one member walk per ticked group |
 * | {@link rulesToFedGroups} | one rule read per ticked rule |
 * | {@link rulesToConditionGroups} | one rule read per ticked rule |
 * | {@link rulesToUpstreamRules} | one rule read per ticked rule, plus the org-wide rules listing |
 *
 * The rule reads are `GET /api/v1/groups/rules/{id}` — a single-entity read with
 * no pagination behind it, so the quote is the whole spend and `walks` is
 * omitted. A member listing and the rules listing are *walks*: Okta pages at
 * 200, so their length is a fact about the org's data rather than arithmetic
 * over the basket. Each is therefore **named** in {@link VerbCost.walks} and its
 * opening page counted in `requests`, instead of a page count being invented
 * here — the same reading `ruleImpact` takes of its target-group walks. The
 * rules listing is quoted whether or not `RulesCache` is warm: a quote may never
 * understate, and this module cannot read that cache synchronously.
 *
 * ## Naming a group costs nothing, and a group that cannot be named is stated
 *
 * A rule names the groups it touches by **id**. A basket entry needs a display
 * name — a row a reader can review — and the org snapshot already holds one for
 * every group the background has walked, so the id → name read here is local and
 * free (`loadCachedGroupIndex`). An id the snapshot cannot name is **not
 * ticked**, and the run says how many were left out and why: ticking a raw id
 * would put a row in the basket that names nothing, and silently dropping it
 * would report a complete conversion that was not (`docs/claims.md`).
 */
import { pluralize, pluralNoun, type Noun } from '@/shared/utils/plural';
import { userDisplayName } from '@/shared/utils/userDisplay';
import { extractReferencedGroupIds } from '@/shared/rules/groupRuleIndex';
import { loadCachedGroupIndex } from '@/sidepanel/hooks/fetchGroupRulesRequest';
import type { OktaGroupRule } from '@/shared/types';
import type { BasketVerb, VerbContext, VerbOutcome } from '../types';
import {
  countOfKind,
  type AddOutcome,
  type SelectionBasket,
  type SelectionKind,
  type SelectionRef,
} from '../../selectionStore';

/** A basket entry as `addMany` takes it — the store stamps the time. */
type UnstampedRef = Omit<SelectionRef, 'pickedAt'>;

/**
 * Entities that were found but could not be ticked, with the clause that states
 * it. `count` is what decides the status; the clause is copy.
 */
interface Shortfall {
  /** How many entities were left out. Never zero — omit the shortfall instead. */
  count: number;
  /** The clause naming the count and the reason, e.g. `2 groups have no name in the org snapshot`. */
  clause: string;
}

/** The ticked entries of one partition, in pick order. */
function pickedOfKind(basket: SelectionBasket, kind: SelectionKind): SelectionRef[] {
  return basket.picked.filter((ref) => ref.kind === kind);
}

/** First-seen wins: an entity reached through two parents is one entry. */
function dedupeById(refs: UnstampedRef[]): UnstampedRef[] {
  const seen = new Set<string>();
  return refs.filter((ref) => (seen.has(ref.id) ? false : (seen.add(ref.id), true)));
}

/**
 * Turn what the basket did with a batch into the one past-tense sentence a pane
 * renders, and the status code it branches on.
 *
 * A refusal is stated outright: the selection cap refuses a batch whole, so
 * the sentence says nothing was added rather than reporting the part that would
 * have fitted.
 *
 * @param outcome - What `addMany` reported.
 * @param noun - The singular noun for the entities added, e.g. `'user'`.
 * @param shortfall - Entities found but not offered to the basket, if any.
 * @returns The verb's outcome.
 */
function describeAdd(outcome: AddOutcome, noun: Noun, shortfall?: Shortfall): VerbOutcome {
  if (outcome.refused > 0) {
    return {
      status: 'refused',
      summary: `Added nothing: the selection cap refused all ${pluralize(outcome.refused, noun)}.`,
    };
  }

  const clauses = [`Added ${pluralize(outcome.added, noun)} to the selection`];
  if (outcome.alreadyPicked > 0) {
    clauses.push(
      `${pluralize(outcome.alreadyPicked, noun)} ${outcome.alreadyPicked === 1 ? 'was' : 'were'} already ticked`,
    );
  }
  if (shortfall) clauses.push(shortfall.clause);

  if (outcome.added === 0 && outcome.alreadyPicked === 0 && !shortfall) {
    return { status: 'nothing-to-do', summary: `Found no ${pluralNoun(0, noun)} to add.` };
  }
  return { status: shortfall ? 'partly-done' : 'done', summary: `${clauses.join('; ')}.` };
}

/** The ticked rules, as Okta returned them, plus the ones that did not arrive. */
interface TickedRules {
  /** Validated raw rules, in whatever order they settled. */
  rules: OktaGroupRule[];
  /** Ticked rules whose definition could not be read — a failure or a cancel. */
  unreadable: number;
}

/**
 * Read every ticked rule's raw definition: one `GET /api/v1/groups/rules/{id}`
 * each, through `runOperation` so the fan-out is one cancellable, budgeted row
 * in the activity bar.
 *
 * The raw rule rather than the cached display shape, because the cost then
 * depends on the basket alone and not on whether `RulesCache` happens to be
 * warm — a quote that has to guess at a cache is not a quote.
 *
 * @param context - The run context.
 * @param name - Operation label for the activity bar.
 */
async function readTickedRules(context: VerbContext, name: string): Promise<TickedRules> {
  const ticked = pickedOfKind(context.basket, 'rule');
  const outcome = await context.api.runOperation(
    name,
    ticked,
    (ref) => context.api.getRawGroupRule(ref.id),
    {
      message: (progress) => `Reading rules (${progress.completed}/${progress.total})`,
      // One single-entity read per rule; `getRawGroupRule` issues it itself, so
      // it carries no `planId` and the leg is the budget rather than the tally.
      plan: { endpoint: '/api/v1/groups/rules', method: 'GET' },
    },
  );

  const rules: OktaGroupRule[] = [];
  for (const result of outcome.results) {
    if (result.status === 'fulfilled' && result.value) rules.push(result.value);
  }
  context.report(`Read ${pluralize(rules.length, 'group rule')}.`);
  return { rules, unreadable: ticked.length - rules.length };
}

/** A shortfall clause for ticked rules that never arrived, or `undefined`. */
function unreadableRulesShortfall(unreadable: number): Shortfall | undefined {
  return unreadable === 0
    ? undefined
    : { count: unreadable, clause: `${pluralize(unreadable, 'group rule')} could not be read` };
}

/** Group ids resolved to basket entries, and the ones the snapshot cannot name. */
interface NamedGroups {
  /** Entries ready for `addMany`, in first-seen order. */
  refs: UnstampedRef[];
  /** Ids with no name in the org snapshot, which are therefore not ticked. */
  unnamed: number;
}

/**
 * Name group ids from the org snapshot — one local read, no API traffic.
 *
 * @param ids - Distinct group ids, in the order they should be ticked.
 * @param oktaOrigin - The connected org, which scopes the snapshot. `null` names
 * nothing rather than reaching into another org's rows.
 */
async function nameGroups(ids: string[], oktaOrigin: string | null): Promise<NamedGroups> {
  const { nameById } = await loadCachedGroupIndex(oktaOrigin);
  const refs: UnstampedRef[] = [];
  let unnamed = 0;
  for (const id of ids) {
    const name = nameById.get(id);
    if (name) refs.push({ kind: 'group', id, name });
    else unnamed += 1;
  }
  return { refs, unnamed };
}

/** A shortfall clause for group ids the snapshot could not name, or `undefined`. */
function unnamedGroupsShortfall(unnamed: number): Shortfall | undefined {
  return unnamed === 0
    ? undefined
    : {
        count: unnamed,
        clause: `${pluralize(unnamed, 'group')} the org snapshot does not name ${unnamed === 1 ? 'was' : 'were'} left out`,
      };
}

/**
 * Add the members of every ticked group to the user selection.
 *
 * The hop from "these groups" to "these people": one member listing per ticked
 * group, walked in full, with every member ticked as a user. A person in two of
 * the ticked groups is one entry — the basket keys on `{kind, id}` and this
 * dedupes before it asks, so the count the run reports is people, not
 * memberships.
 */
export const groupMembersToUsers: BasketVerb = {
  id: 'group-members-to-users',
  label: "Add these groups' members",
  title: "Add these groups' members to the user selection",
  path: 'convert',
  needs: ['group'],
  cost: (basket) => ({
    requests: countOfKind(basket, 'group'),
    walks: [{ count: countOfKind(basket, 'group'), kind: 'membership' }],
    writes: 0,
  }),
  async run(context) {
    const groups = pickedOfKind(context.basket, 'group');
    const outcome = await context.api.runOperation(
      "Add groups' members to the selection",
      groups,
      (group, _index, planId) => context.api.getAllGroupMembers(group.id, { planId }),
      {
        message: (progress) => `Reading members (${progress.completed}/${progress.total})`,
        plan: { endpoint: '/api/v1/groups', method: 'GET' },
      },
    );

    const refs: UnstampedRef[] = [];
    let unreadable = 0;
    for (const result of outcome.results) {
      if (result.status === 'fulfilled' && result.value) {
        for (const member of result.value) {
          refs.push({ kind: 'user', id: member.id, name: userDisplayName(member) });
        }
      } else {
        unreadable += 1;
      }
    }

    const distinct = dedupeById(refs);
    context.report(`Read ${pluralize(distinct.length, 'member')}.`);
    return describeAdd(
      context.addMany(distinct),
      'user',
      unreadable === 0
        ? undefined
        : {
            count: unreadable,
            clause: `${pluralize(unreadable, 'group')} could not be read`,
          },
    );
  },
};

/**
 * Add the groups every ticked rule assigns users to.
 *
 * A rule's *feeding* set — `actions.assignUserToGroups` — which is the axis that
 * answers "what does this rule populate", as distinct from the groups it
 * consults to decide ({@link rulesToConditionGroups}). The two stay separate for
 * the same reason `shared/rules/groupRuleIndex` keeps them apart: a group a rule
 * reads is not a group a rule fills.
 */
export const rulesToFedGroups: BasketVerb = {
  id: 'rules-to-fed-groups',
  label: 'Add the groups these rules feed',
  title: 'Add the groups these rules feed to the group selection',
  path: 'convert',
  needs: ['rule'],
  cost: (basket) => ({ requests: countOfKind(basket, 'rule'), writes: 0 }),
  async run(context) {
    const { rules, unreadable } = await readTickedRules(
      context,
      'Add the groups these rules feed to the selection',
    );

    const ids = [
      ...new Set(rules.flatMap((rule) => rule.actions?.assignUserToGroups?.groupIds ?? [])),
    ];
    const named = await nameGroups(ids, context.oktaOrigin);

    return describeAdd(
      context.addMany(named.refs),
      'group',
      unreadableRulesShortfall(unreadable) ?? unnamedGroupsShortfall(named.unnamed),
    );
  },
};

/**
 * Add the groups named in every ticked rule's condition.
 *
 * The *used-in* axis: the groups the rule consults before it decides, read off
 * the condition expression by `extractReferencedGroupIds`, which scans the
 * argument lists of the id-taking membership functions quote-aware rather than
 * pattern-matching the expression text.
 *
 * Only the **id-taking** functions — `isMemberOfGroup`, `isMemberOfAnyGroup` —
 * yield a group this can tick. The name-taking variants (`…GroupName`,
 * `…NameStartsWith`, `…NameContains`, `…NameRegex`) carry no id, and resolving a
 * name — let alone a prefix or a pattern — to an id needs a whole-org group walk
 * this verb does not quote and would not be entitled to spend unannounced.
 */
export const rulesToConditionGroups: BasketVerb = {
  id: 'rules-to-condition-groups',
  label: "Add the groups in these rules' conditions",
  title: "Add the groups named in these rules' conditions to the group selection",
  path: 'convert',
  needs: ['rule'],
  cost: (basket) => ({ requests: countOfKind(basket, 'rule'), writes: 0 }),
  async run(context) {
    const { rules, unreadable } = await readTickedRules(
      context,
      "Add these rules' condition groups to the selection",
    );

    const ids = conditionGroupIds(rules);
    const named = await nameGroups(ids, context.oktaOrigin);

    return describeAdd(
      context.addMany(named.refs),
      'group',
      unreadableRulesShortfall(unreadable) ?? unnamedGroupsShortfall(named.unnamed),
    );
  },
};

/** The distinct group ids the given rules' conditions reference, in first-seen order. */
function conditionGroupIds(rules: readonly OktaGroupRule[]): string[] {
  return [
    ...new Set(
      rules.flatMap((rule) => extractReferencedGroupIds(rule.conditions?.expression?.value)),
    ),
  ];
}

/**
 * Add the rules that feed the groups these rules' conditions read — two hops.
 *
 * This is the "what would have to change upstream" question. A rule that admits
 * everyone in *Contractors* is only as correct as whatever fills *Contractors*,
 * and that is a different rule on a different screen. Hop one reads the ticked
 * rules' condition groups exactly as {@link rulesToConditionGroups} does; hop two
 * asks the org-wide rules listing which rules assign users *into* those groups,
 * and ticks them.
 *
 * Hop two is one listing for the whole org rather than a lookup per group: the
 * reverse index only exists over the complete rule set, and asking per group
 * would make the cost depend on what hop one happened to find — a number no
 * quote could have stated in advance.
 */
export const rulesToUpstreamRules: BasketVerb = {
  id: 'rules-to-upstream-rules',
  label: 'Add the rules upstream of these rules',
  title: "Add the rules that feed these rules' condition groups to the rule selection",
  path: 'convert',
  needs: ['rule'],
  cost: (basket) => ({
    requests: countOfKind(basket, 'rule') + 1,
    walks: [{ count: 1, kind: 'group-rule' }],
    writes: 0,
  }),
  async run(context) {
    const { rules, unreadable } = await readTickedRules(
      context,
      'Add the rules upstream of these rules to the selection',
    );

    const groupIds = new Set(conditionGroupIds(rules));
    context.report(`Reading the rules that feed ${pluralize(groupIds.size, 'group')}.`);

    const allRules = await context.api.ensureGroupRulesLoaded();
    if (!allRules) {
      return {
        status: 'partly-done',
        summary: 'Added no rules: the org-wide rules listing could not be read.',
      };
    }

    const upstream = allRules.filter((rule) => rule.groupIds.some((id) => groupIds.has(id)));
    const refs = dedupeById(
      upstream.map((rule) => ({ kind: 'rule', id: rule.id, name: rule.name })),
    );

    return describeAdd(context.addMany(refs), 'group rule', unreadableRulesShortfall(unreadable));
  },
};

/** Every converter, registered by `sidepanel/selection/verbs/registry`. */
const converters: BasketVerb[] = [
  groupMembersToUsers,
  rulesToFedGroups,
  rulesToConditionGroups,
  rulesToUpstreamRules,
];

export default converters;
