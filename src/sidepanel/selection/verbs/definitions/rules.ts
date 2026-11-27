/**
 * @module sidepanel/selection/verbs/definitions/rules
 * @description The two group-rule lifecycle verbs: turn the ticked rules on, and
 * turn them off.
 *
 * ## Why the confirm is an impact preview and not a count
 *
 * "Deactivate 6 rules" is a true sentence that tells the reader nothing. What a
 * rule is worth is the membership it currently explains, and that is a fact
 * about Okta's data rather than about the basket — so both verbs read first and
 * offer second. The preflight captures {@link RuleImpactSummary} per rule and
 * states, per rule, **which of its target groups' members it is the sole
 * membership source for**.
 *
 * That population is deliberately *not* described as "who loses access"
 * (`shared/membership/ruleImpact`'s header, `docs/claims.md`): on deactivate
 * nobody moves — those members simply stop being explained by any rule. The
 * lines say what was measured and stop there.
 *
 * ## What the preflight refuses to round off
 *
 * - A rule whose **rule inventory came back empty** is *unanswered*, not clean:
 *   there was nothing to compare it against, which is a different claim from
 *   "checked, nothing else holds these members". It is stated as unanswered and
 *   never counted as a rule holding nobody (the same call `reports.ts` makes).
 * - A rule that **could not be read** has an unknown current state, so it is not
 *   written at all — a run cannot claim to change a rule it never saw.
 * - A rule **already in the target state** is a no-op, not a change. It is
 *   excluded from `writes` and the preflight says how many were already there,
 *   rather than quoting a write that would do nothing.
 *
 * ## Irreversibility is stated, not implied
 *
 * `hooks/useUndoAction` declares both `ACTIVATE_RULE` and `DEACTIVATE_RULE`
 * un-undoable, for different reasons, and each verb's confirm carries its own
 * sentence. Turning a rule back on re-evaluates it against every user: a new run
 * with its own cost and confirmation, not a restore.
 */
import type { OktaGroupRule } from '@/shared/types';
import { createLogger } from '@/shared/utils/logger';
import { pluralize, pluralNoun, type NounForms } from '@/shared/utils/plural';
import type { RuleImpactSummary } from '@/shared/membership/ruleImpact';
import type { SelectionBasket } from '../../selectionStore';
import type {
  BasketVerb,
  VerbContext,
  VerbCost,
  VerbOutcome,
  VerbPreflight,
  VerbStatus,
} from '../types';

const log = createLogger('BasketVerbs');

/** Irregular-free nouns spelled out so the stated facts read as English. */
const RULE: NounForms = { one: 'rule', other: 'rules' };
const MEMBER: NounForms = { one: 'member', other: 'members' };
const TARGET_GROUP: NounForms = { one: 'target group', other: 'target groups' };
/** Subject-verb agreement for the held-solely count, which may be exactly one. */
const IS: NounForms = { one: 'is', other: 'are' };

/** The lifecycle state one of these verbs moves a rule into. */
type TargetState = 'ACTIVE' | 'INACTIVE';

/** A ticked rule reduced to what the verbs need. */
interface RuleRef {
  /** Okta rule id. */
  id: string;
  /** Display name, as it read when ticked. */
  name: string;
}

/**
 * The preflight's findings, handed to `run` so it measures nothing twice.
 *
 * A target is a rule that was readable **and** is not already in the state the
 * verb moves rules into — everything else contributes no write.
 */
interface RulesPayload {
  /** The rules the run will write, in basket order. */
  targets: RuleRef[];
}

/** The rules ticked in a basket, in pick order. */
function pickedRules(basket: SelectionBasket): RuleRef[] {
  return basket.picked.filter((ref) => ref.kind === 'rule').map(({ id, name }) => ({ id, name }));
}

/** Whether a payload is one of these verbs' own. Narrows `VerbPreflight.payload`. */
function isRulesPayload(value: unknown): value is RulesPayload {
  return (
    typeof value === 'object' && value !== null && Array.isArray((value as RulesPayload).targets)
  );
}

/** What the reader calls the target state in a sentence. */
function stateWord(state: TargetState): string {
  return state === 'ACTIVE' ? 'on' : 'off';
}

/**
 * One rule after its definition was read: either its raw form, or the reason it
 * has none.
 */
interface ReadRule {
  ref: RuleRef;
  raw: OktaGroupRule | null;
}

/**
 * How one rule's impact capture came back.
 *
 * `unanswered` is its own outcome rather than a zero: an empty inventory and a
 * failed capture both leave no number, and neither is "holds nobody up".
 */
type Impact =
  | { kind: 'measured'; summary: RuleImpactSummary }
  | { kind: 'no-targets' }
  | { kind: 'unanswered'; reason: string };

/** The line stating what one rule was measured to hold up. */
function impactLine(name: string, impact: Impact): string {
  if (impact.kind === 'no-targets') {
    return `${name}: assigns nobody to a group, so it holds no membership up.`;
  }
  if (impact.kind === 'unanswered') {
    return `${name}: what it holds up cannot be determined, because ${impact.reason}.`;
  }
  const { totalHeldSolely, distinctMemberCount, targetGroups } = impact.summary;
  return (
    `${name}: ${totalHeldSolely.toLocaleString()} of ` +
    `${distinctMemberCount.toLocaleString()} ${pluralNoun(distinctMemberCount, MEMBER)} across ` +
    `${pluralize(targetGroups.length, TARGET_GROUP)} ` +
    `${pluralNoun(totalHeldSolely, IS)} held by this rule alone.`
  );
}

/** Read every ticked rule's raw definition, in basket order. `null` when cancelled. */
async function readRules(context: VerbContext, rules: RuleRef[]): Promise<ReadRule[] | null> {
  const outcome = await context.api.runOperation(
    'Reading rule definitions',
    rules,
    async (ref) => ({ ref, raw: await context.api.getRawGroupRule(ref.id) }),
    {
      message: (progress) => `Read ${progress.completed}/${progress.total} rule definitions`,
      plan: { endpoint: '/api/v1/groups/rules', method: 'GET' },
    },
  );

  if (outcome.cancelled) return null;

  // `results` carries one entry per input item in original order, so the
  // confirm's lines read in basket order however the reads completed.
  return outcome.results.map((result) => ({
    ref: result.item,
    raw: result.status === 'fulfilled' ? (result.value?.raw ?? null) : null,
  }));
}

/** Capture what each rule holds up, one rule at a time. */
async function captureImpacts(
  context: VerbContext,
  writable: { ref: RuleRef; raw: OktaGroupRule }[],
): Promise<Map<string, Impact>> {
  const inputs = writable.map(({ ref, raw }) => ({
    id: ref.id,
    name: raw.name || ref.name,
    groupIds: raw.actions?.assignUserToGroups?.groupIds ?? [],
  }));

  const impacts = new Map<string, Impact>();
  for (const input of inputs) {
    if (input.groupIds.length === 0) impacts.set(input.id, { kind: 'no-targets' });
  }

  const toCapture = inputs.filter((input) => input.groupIds.length > 0);
  if (toCapture.length === 0) return impacts;

  // Each capture fans out over its own target groups, so this outer pass runs
  // one rule at a time rather than stacking two fan-outs on the scheduler.
  const captured = await context.api.runOperation(
    'Rule impact preview',
    toCapture,
    async (input) => ({ id: input.id, summary: await context.api.captureRuleImpact(input) }),
    {
      concurrency: 1,
      message: (progress) => `Measured ${progress.completed}/${progress.total} rules`,
    },
  );

  for (const result of captured.results) {
    const input = result.item;
    if (result.status !== 'fulfilled' || !result.value) {
      log.warn('A rule impact capture did not complete', { ruleId: input.id });
      impacts.set(input.id, {
        kind: 'unanswered',
        reason: 'the impact capture did not complete',
      });
      continue;
    }
    if (result.value.summary.emptyRuleInventory) {
      // Nothing to compare this rule against is a different answer from
      // "checked, nothing else holds these members", and reporting it as `0`
      // would read as the second one (`docs/claims.md`).
      log.warn('Rule inventory was empty; reporting the impact as unanswered', {
        ruleId: input.id,
      });
      impacts.set(input.id, {
        kind: 'unanswered',
        reason: "the org's rule inventory came back empty, so nothing could be compared",
      });
      continue;
    }
    impacts.set(input.id, { kind: 'measured', summary: result.value.summary });
  }

  return impacts;
}

/** Measure what one lifecycle run would do, and state it line by line. */
async function measure(context: VerbContext, state: TargetState): Promise<VerbPreflight> {
  const rules = pickedRules(context.basket);
  const read = await readRules(context, rules);
  if (!read) {
    return {
      cost: { requests: 0, writes: 0 },
      items: 0,
      lines: [],
      refusal: {
        code: 'nothing-to-do',
        message: 'The rule read was cancelled, so nothing was measured.',
      },
    };
  }

  const unreadable = read.filter((entry) => !entry.raw);
  const already = read.filter((entry) => entry.raw?.status === state);
  const writable = read
    .filter((entry): entry is { ref: RuleRef; raw: OktaGroupRule } => !!entry.raw)
    .filter((entry) => entry.raw.status !== state);

  const impacts = await captureImpacts(context, writable);

  const lines: string[] = [
    ...writable.map((entry) =>
      impactLine(
        entry.raw.name || entry.ref.name,
        impacts.get(entry.ref.id) ?? {
          kind: 'unanswered',
          reason: 'the impact capture did not run',
        },
      ),
    ),
    ...unreadable.map(
      (entry) =>
        `${entry.ref.name}: could not be read, so its current state and what it holds up cannot be determined. It is left alone.`,
    ),
  ];

  if (already.length > 0) {
    lines.push(
      `${pluralize(already.length, RULE)} of the ${rules.length} selected ${pluralNoun(already.length, IS)} already ${stateWord(state)}, so nothing is written for ${pluralNoun(already.length, { one: 'it', other: 'them' })}.`,
    );
  }

  const targets: RuleRef[] = writable.map((entry) => ({
    id: entry.ref.id,
    name: entry.raw.name || entry.ref.name,
  }));

  if (targets.length === 0) {
    return {
      cost: { requests: 0, writes: 0 },
      items: 0,
      lines,
      refusal: {
        code: 'nothing-to-do',
        message:
          already.length === rules.length
            ? `Every selected rule is already ${stateWord(state)}.`
            : `No selected rule can be turned ${stateWord(state)}.`,
      },
    };
  }

  return {
    // One lifecycle POST per rule the run will change, and nothing else.
    cost: { requests: targets.length, writes: targets.length },
    items: targets.length,
    lines,
    confirm:
      targets.length === 1
        ? {
            title: `Turn ${stateWord(state)} ${targets[0].name}`,
            label: `Turn rule ${stateWord(state)}`,
          }
        : {
            title: `Turn ${pluralize(targets.length, RULE)} ${stateWord(state)}`,
            label: `Turn ${pluralize(targets.length, RULE)} ${stateWord(state)}`,
          },
    payload: { targets } satisfies RulesPayload,
  };
}

/** Perform one lifecycle run over the rules the preflight named. */
async function perform(
  context: VerbContext,
  preflight: VerbPreflight | undefined,
  state: TargetState,
  verbId: string,
): Promise<VerbOutcome> {
  const payload = preflight?.payload;
  if (!isRulesPayload(payload)) {
    // The runner always preflights a write verb, so this is a broken client
    // rather than a state a reader can reach.
    throw new Error(`${verbId} was run without its preflight`);
  }

  const { targets } = payload;
  if (targets.length === 0) {
    return {
      status: 'nothing-to-do',
      summary: `No rule needed turning ${stateWord(state)}.`,
    };
  }

  const write =
    state === 'ACTIVE' ? context.api.activateGroupRule : context.api.deactivateGroupRule;

  // No `plan` is declared: the lifecycle calls take no `planId`, so a declared
  // budget would sit on the ledger with nothing ever charged against it.
  const outcome = await context.api.runOperation(
    state === 'ACTIVE' ? 'Turning rules on' : 'Turning rules off',
    targets,
    async (target) => ({ target, result: await write(target.id) }),
    {
      message: (progress) =>
        `Turned ${progress.completed}/${progress.total} rules ${stateWord(state)}`,
    },
  );

  const rows: (string | null)[][] = [];
  let changed = 0;
  let failed = 0;
  for (const result of outcome.results) {
    const target = result.item;
    const written = result.status === 'fulfilled' ? result.value?.result : undefined;
    const ok = written?.kind === 'done';
    if (ok) changed += 1;
    else failed += 1;
    // A code, never Okta's free-form text: `refused` (Okta answered no),
    // `unconfirmed` (no confirmation, so it may have applied), `no answer`
    // (the request threw) or `not sent` (the run stopped first).
    const reason = ok
      ? null
      : written !== undefined
        ? written.kind === 'failed'
          ? 'refused'
          : 'unconfirmed'
        : result.status === 'rejected'
          ? 'no answer'
          : 'not sent';
    rows.push([target.id, target.name, ok ? 'success' : 'failed', reason]);
  }

  const status: VerbStatus = failed === 0 ? 'done' : changed === 0 ? 'failed' : 'partly-done';

  return {
    status,
    summary:
      failed === 0
        ? `Turned ${pluralize(changed, RULE)} ${stateWord(state)}.`
        : `Turned ${pluralize(changed, RULE)} ${stateWord(state)}; ${pluralize(failed, RULE)} could not be changed and ${pluralNoun(failed, { one: 'stays', other: 'stay' })} as ${pluralNoun(failed, { one: 'it was', other: 'they were' })}.`,
    detail: {
      filenameStem: state === 'ACTIVE' ? 'rules-turned-on' : 'rules-turned-off',
      headers: ['Rule ID', 'Rule name', 'Outcome', 'Reason'],
      rows,
    },
  };
}

/**
 * What the **preflight** costs, given the basket alone: per ticked rule, one
 * `/api/v1/groups/rules/{id}` read (the basket carries no rule status and no
 * target groups) plus one rules listing for the inventory the attribution is
 * computed against — served free from a complete org snapshot.
 *
 * Each target group then costs one group-meta read plus a member walk, and the
 * target list does not exist until the rule has been read, so that spend lands
 * on the capture's own plan rather than in this quote — the same arithmetic
 * `rule-impact` states. The run's own cost is quoted by
 * {@link VerbPreflight.cost} once the preflight has counted it.
 */
function preflightCost(basket: SelectionBasket): VerbCost {
  return { requests: pickedRules(basket).length * 2, writes: 0 };
}

/**
 * Turn the ticked group rules on.
 *
 * Audit entries, not undo: `ACTIVATE_RULE` is declared un-undoable in
 * `hooks/useUndoAction`, because turning the rule off again does not recall the
 * memberships it granted while it was on.
 */
export const activateRulesVerb: BasketVerb = {
  id: 'activate-rules',
  label: 'Turn rules on',
  title: 'Turn these group rules on',
  path: 'write',
  write: { effect: 'adds', records: 'ACTIVATE_RULE' },
  needs: ['rule'],
  cost: preflightCost,

  preflight(context: VerbContext): Promise<VerbPreflight> {
    return measure(context, 'ACTIVE');
  },

  run(context: VerbContext, preflight?: VerbPreflight): Promise<VerbOutcome> {
    return perform(context, preflight, 'ACTIVE', 'activate-rules');
  },
};

/**
 * Turn the ticked group rules off.
 *
 * Nobody moves when a rule is turned off — the members it held are simply no
 * longer explained by any rule — which is why the confirm reports what each rule
 * holds up rather than claiming anyone loses access.
 */
export const deactivateRulesVerb: BasketVerb = {
  id: 'deactivate-rules',
  label: 'Turn rules off',
  title: 'Turn these group rules off',
  path: 'write',
  write: { effect: 'stops', records: 'DEACTIVATE_RULE' },
  needs: ['rule'],
  cost: preflightCost,

  preflight(context: VerbContext): Promise<VerbPreflight> {
    return measure(context, 'INACTIVE');
  },

  run(context: VerbContext, preflight?: VerbPreflight): Promise<VerbOutcome> {
    return perform(context, preflight, 'INACTIVE', 'deactivate-rules');
  },
};

/** The Actions pane's group-rule lifecycle verbs. */
export default [activateRulesVerb, deactivateRulesVerb];
