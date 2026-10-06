/**
 * @module sidepanel/components/rules/builder/ruleBuilderSave
 * @description Whether the builder rung offers **Save** (an existing rule) or **Create**
 * (a new one), why not when it does not, and the entry labels that follow from it.
 *
 * Pure. Every gate here reads a code — the parse state, the rule's status, the
 * `putAcceptsExpressionChange` fact — and never a sentence, so the copy beside each
 * code can be rewritten without moving a decision (`docs/claims.md`). A withheld save
 * is **omitted**, never shipped disabled; the rung states {@link saveWithheldText} once
 * instead, so the reader knows why the verb is not there.
 *
 * The entry labels ride the same gate. **Edit condition** and **New rule** promise a
 * save, so they are used only where one can be offered; otherwise the entry reads
 * **Draft condition** / **Draft new rule**, which promises only a draft.
 */
import type { FormattedRule } from '../../../../shared/types';
import {
  RULE_CONDITION_FACTS,
  conditionSaveNotice,
  type RuleConditionFacts,
} from '../../../../shared/rules/ruleConditionFacts';
import {
  conditionSaveAvailability,
  type ConditionSaveBlock,
} from '../../../selection/verbs/ruleCondition';
import type { RuleSourceState } from './useRuleBuilder';
import type { DraftEnvelope } from './useRuleDrafts';

/**
 * Whether the builder can set a new rule's name and target groups. `true` since the
 * envelope section (`RuleEnvelopeSection`) shipped: a new-rule draft can carry both,
 * so **Create** can be offered and the list's entry reads **New rule**.
 */
export const RULE_BUILDER_EDITS_ENVELOPE = true;

/** Why Save or Create is not offered. A code; the sentence is {@link saveWithheldText}. */
export type BuilderSaveWithheld =
  /** No Okta tab is connected, so nothing can be written. */
  | 'not-connected'
  /** The rule is Broken (`INVALID`); Okta accepts only a delete. */
  | 'broken'
  /** See `ConditionSaveBlock`: the in-place condition change is unverified or refused. */
  | ConditionSaveBlock
  /** The editor is empty. */
  | 'empty'
  /** The text does not parse. It can be copied; it never saves. */
  | 'unparseable'
  /** The text is what Okta holds: there is nothing to save. */
  | 'unchanged'
  /** A new rule's draft carries no name, no target group, or neither. */
  | 'needs-name'
  | 'needs-targets'
  | 'needs-name-and-targets'
  /** The admin-group preflight found a target this draft adds holding admin roles. */
  | 'admin-target';

/** The gate's answer. */
export type BuilderSaveGate =
  | {
      offered: true;
      /** Whether the "& activate" sibling is offered: an inactive rule, or any create. */
      activate: boolean;
    }
  | { offered: false; reason: BuilderSaveWithheld };

/** Input to {@link builderSaveGate}. */
export interface BuilderSaveGateInput {
  /** The rule being edited; `null` for a new rule. */
  rule: Pick<FormattedRule, 'status'> | null;
  /** Whether the editor text parses. */
  parseState: RuleSourceState;
  /** Whether the draft differs from what Okta holds. Ignored for a new rule. */
  changed: boolean;
  /**
   * Whether the condition text differs from what Okta holds. Only a changed condition
   * rests on the `putAcceptsExpressionChange` fact; a draft that changes only the name
   * or targets does not. Defaults to {@link BuilderSaveGateInput.changed}.
   */
  expressionChanged?: boolean;
  /** Whether an Okta tab is connected and a write path is wired. */
  connected: boolean;
  /** The new rule's envelope. Ignored for an existing rule. */
  envelope?: DraftEnvelope;
  /** Targets the draft adds that the admin-group preflight found holding admin roles. */
  adminTargets?: readonly string[];
  /** Defaults to `RULE_CONDITION_FACTS`. */
  facts?: RuleConditionFacts;
}

/** The new-rule envelope's missing parts, as one code. */
function missingEnvelope(envelope: DraftEnvelope | undefined): BuilderSaveWithheld | null {
  const hasName = (envelope?.name ?? '').trim() !== '';
  const hasTargets = (envelope?.groupIds ?? []).length > 0;
  if (hasName && hasTargets) return null;
  if (!hasName && !hasTargets) return 'needs-name-and-targets';
  return hasName ? 'needs-targets' : 'needs-name';
}

/**
 * Decide whether the builder offers Save (existing rule) or Create (new rule).
 *
 * The first reason that holds wins, persistent ones first, so the one notice the rung
 * shows names what the reader would have to change before anything else matters.
 *
 * @param input - See {@link BuilderSaveGateInput}.
 */
export function builderSaveGate({
  rule,
  parseState,
  changed,
  expressionChanged = changed,
  connected,
  envelope,
  adminTargets = [],
  facts = RULE_CONDITION_FACTS,
}: BuilderSaveGateInput): BuilderSaveGate {
  if (!connected) return { offered: false, reason: 'not-connected' };
  const adminBlocked = adminTargets.length > 0;

  if (rule === null) {
    const missing = missingEnvelope(envelope);
    if (missing) return { offered: false, reason: missing };
    if (parseState === 'empty') return { offered: false, reason: 'empty' };
    if (parseState === 'invalid') return { offered: false, reason: 'unparseable' };
    if (adminBlocked) return { offered: false, reason: 'admin-target' };
    return { offered: true, activate: true };
  }

  if (rule.status === 'INVALID') return { offered: false, reason: 'broken' };
  const availability = conditionSaveAvailability(facts);
  // With nothing staged yet, the persistent reason still leads, so the reader learns
  // before typing that a changed condition will not save.
  if ((expressionChanged || !changed) && !availability.available) {
    return { offered: false, reason: availability.reason };
  }
  if (parseState === 'empty') return { offered: false, reason: 'empty' };
  if (parseState === 'invalid') return { offered: false, reason: 'unparseable' };
  if (!changed) return { offered: false, reason: 'unchanged' };
  if (adminBlocked) return { offered: false, reason: 'admin-target' };
  return { offered: true, activate: rule.status === 'INACTIVE' };
}

/** The clause that says why a new rule's envelope cannot be filled in here. */
const ENVELOPE_CLAUSE = RULE_BUILDER_EDITS_ENVELOPE
  ? 'Add them to create the rule.'
  : 'This panel does not set them yet, so copy the expression into a new rule in Okta.';

/**
 * The one sentence the rung shows while Save or Create is withheld.
 *
 * @param reason - Why it is withheld.
 * @param facts - Defaults to `RULE_CONDITION_FACTS`; worded by `conditionSaveNotice`.
 */
export function saveWithheldText(
  reason: BuilderSaveWithheld,
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string {
  switch (reason) {
    case 'not-connected':
      return 'No Okta tab is connected, so nothing here can be saved. Copy the expression instead.';
    case 'broken':
      return 'This rule is Broken. Okta accepts only a delete for a Broken rule, so a changed condition is not saved here. Copy the expression into a new rule instead.';
    case 'put-unverified':
    case 'put-refused':
      return conditionSaveNotice(facts) ?? '';
    case 'empty':
      return 'There is no condition here, so there is nothing to save.';
    case 'unparseable':
      return 'This text does not parse, so it is not saved. Copy still copies it exactly as written.';
    case 'unchanged':
      return 'This is the condition Okta holds, so there is nothing to save.';
    case 'needs-name':
      return `A new rule needs a name. ${ENVELOPE_CLAUSE}`;
    case 'needs-targets':
      return `A new rule needs at least one target group. ${ENVELOPE_CLAUSE}`;
    case 'needs-name-and-targets':
      return `A new rule needs a name and at least one target group. ${ENVELOPE_CLAUSE}`;
    case 'admin-target':
      return 'A target group this draft adds holds admin roles, so nothing is saved until it is removed.';
  }
}

/**
 * The label for the way into the builder from a rule's _When_ card, and the builder's
 * crumb. **Edit condition** only where a changed condition can be saved.
 *
 * @param status - The rule's status. A Broken rule never saves.
 * @param facts - Defaults to `RULE_CONDITION_FACTS`.
 */
export function conditionEntryLabel(
  status: FormattedRule['status'],
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): 'Edit condition' | 'Draft condition' {
  return status !== 'INVALID' && conditionSaveAvailability(facts).available
    ? 'Edit condition'
    : 'Draft condition';
}

/** The rules list's way into a new rule: its label and the `title` that says what it does. */
export function newRuleEntry(): { label: 'New rule' | 'Draft new rule'; title: string } {
  return RULE_BUILDER_EDITS_ENVELOPE
    ? { label: 'New rule', title: 'Write a new rule’s condition, name and target groups.' }
    : {
        label: 'Draft new rule',
        title:
          'Write a new rule’s condition and copy it into Okta. This panel does not set a new rule’s name or target groups yet.',
      };
}

/**
 * The builder rung's crumb: its entry's label, for an existing rule or a new one.
 *
 * @param ruleId - The rule being edited; `null` for a new rule.
 * @param rules - The loaded rules. A rule not among them reads as unsaveable.
 * @param facts - Defaults to `RULE_CONDITION_FACTS`.
 */
export function builderEntryLabel(
  ruleId: string | null,
  rules: readonly Pick<FormattedRule, 'id' | 'status'>[],
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string {
  if (ruleId === null) return newRuleEntry().label;
  return conditionEntryLabel(rules.find((r) => r.id === ruleId)?.status ?? 'INVALID', facts);
}
