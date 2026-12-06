/**
 * @module sidepanel/components/rules/builder/useRuleConditionRun
 * @description Runs the builder's **Save** and **Create** through the house `VerbRunner`, and
 * reacts to how each run ends.
 *
 * @remarks
 * - The shape is `useRuleTargetRun`'s: an ad-hoc basket (the one rule, or none for a create),
 *   one `useVerbRun` machine, and the verb factories from `selection/verbs/ruleCondition`
 *   built from the draft at press time.
 * - Whether a verb is offered at all is {@link builderSaveGate}'s. This hook binds only what
 *   the gate offers, so a withheld verb has no handler to wire.
 * - The verb host writes through `executeRuleEdit` and `executeRuleCreate`, bound to the
 *   rung's one Okta client. No second instance is mounted here.
 * - The verb host settles by re-reading the rules (the tab's after-write reload) once anything
 *   was sent. Once a save landed, it also drops the draft and moves the editor's baseline to
 *   the saved text until the reloaded rule catches up ({@link useSavedBaseline}).
 * - The verb host follows up. *Undo* opens the history's own confirm over the recorded entry
 *   ({@link useRuleConditionUndo}). *Resume* and *Activate* go through the tab's rule
 *   lifecycle. *Review* and *Open rule* open the rule's rung. *Back to edit* closes the
 *   results and returns focus to the editor, where the draft still is.
 * - The confirm quotes the preview only when it was run on the exact text being saved. The
 *   byte-equal guard is applied here and again inside the verb.
 *
 * @see docs/rule-builder.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormattedRule } from '../../../../shared/types';
import type { RuleConditionFacts } from '../../../../shared/rules/ruleConditionFacts';
import { ruleBasket } from '../../../selection/cohortBasket';
import {
  EMPTY_BASKET,
  countsByKind,
  type SelectionBasket,
} from '../../../selection/selectionStore';
import { useSelection } from '../../../selection/useSelection';
import {
  createRuleVerb,
  editRuleConditionVerb,
  type RuleConditionVerbHost,
} from '../../../selection/verbs/ruleCondition';
import type { PreviewSummary } from '../../../selection/verbs/ruleConditionOutcome';
import type { CheckAdminTargets } from '../../../selection/verbs/ruleAdminTargets';
import type { VerbContext, VerbReport } from '../../../selection/verbs/types';
import { executeRuleCreate, executeRuleEdit } from '../../../hooks/ruleEditRun';
import type { useOktaApi } from '../../../hooks/useOktaApi';
import { useVerbRun, type VerbRun } from '../../selection/run/useVerbRun';
import type { RuleBuilder } from './useRuleBuilder';
import type { RuleDraftKey, RuleDrafts } from './useRuleDrafts';
import { builderSaveGate, saveWithheldText, type BuilderSaveGate } from './ruleBuilderSave';
import { useRuleConditionUndo, type RuleConditionUndo } from './useRuleConditionUndo';

/** What the tab hands the builder so it can write. Absent: the builder only drafts. */
export interface RuleBuilderSaveHost {
  /** The tab's one Okta client. */
  api: ReturnType<typeof useOktaApi>;
  /** The connected Okta tab, or `null`. With none, nothing is offered. */
  targetTabId: number | null;
  /** The connected org's origin, for the verb context. */
  oktaOrigin?: string | null;
  /** Re-read the rules after a write. */
  onWriteSettled: () => void;
  /** Turn a rule on; the tab's `useRuleLifecycle.activateRule`. */
  onActivateRule: (ruleId: string) => void;
  /** Open a rule's rung, once the list holds it. */
  onOpenRule: (ruleId: string) => void;
}

/** Options for {@link useRuleConditionRun}. */
export interface UseRuleConditionRunOptions {
  /** The rule being edited; `null` for a new rule. */
  rule: FormattedRule | null;
  /** The draft this rung edits. */
  draftKey: RuleDraftKey;
  /** The tab's draft store. */
  drafts: RuleDrafts;
  /** The builder's text, parse and baseline. */
  builder: Pick<RuleBuilder, 'source' | 'state' | 'hasDraft' | 'baseline' | 'envelope'>;
  /** Every loaded rule, for the `name-taken` check. */
  rules?: readonly FormattedRule[];
  /** The preview's finished answer, if any. Quoted only when it matches the text. */
  prediction: PreviewSummary | null;
  /** The write side. Absent: Save and Create are withheld as `not-connected`. */
  host?: RuleBuilderSaveHost;
  /** The facts the gate and the verb branch on. */
  facts: RuleConditionFacts;
  /** Return focus to the editor. */
  focusEditor: () => void;
  /** Called with the saved text once a save on an existing rule landed. */
  onSaved: (expression: string) => void;
  /** Display names for the envelope's targets, staged ones included. */
  envelopeNames?: Readonly<Record<string, string>>;
  /** The admin-group preflight read the verbs call (`useAdminTargetCheck`). */
  checkAdminTargets?: CheckAdminTargets;
  /** Added targets the preflight found holding admin roles; any withholds Save. */
  adminTargets?: readonly string[];
}

/** What {@link useRuleConditionRun} hands the rung. */
export interface RuleConditionRun {
  /** The run machine, for `VerbRunner`. */
  run: VerbRun;
  /** The run's basket, also `VerbRunner`'s. */
  basket: SelectionBasket;
  /** Whether Save / Create is offered, and why not. */
  gate: BuilderSaveGate;
  /** The one sentence stating why Save / Create is not offered; `null` when it is. */
  notice: string | null;
  /** Save an existing rule. Absent unless offered. */
  save?: () => void;
  /** Save and turn on an inactive rule. Absent unless offered. */
  saveAndActivate?: () => void;
  /** Create the new rule. Absent unless offered. */
  create?: () => void;
  /** Create the new rule and turn it on. Absent unless offered. */
  createAndActivate?: () => void;
  /** The undo confirm a save's results can open. */
  undo: RuleConditionUndo;
}

/**
 * The editor's baseline right after a save: the saved text, held until the tab's
 * reload replaces the rule (its `lastUpdated` moves), so the editor never flashes
 * back to the pre-save condition in between.
 *
 * @param rule - The rule being edited; `null` for a new rule.
 * @returns The held text (or `null`) and the setter a save calls.
 */
export function useSavedBaseline(rule: FormattedRule | null) {
  const [held, setHeld] = useState<{ expression: string; against: string | undefined } | null>(
    null,
  );
  // Adjusted during render: once the reload lands, the rule's own text is the baseline.
  if (held !== null && (rule === null || rule.lastUpdated !== held.against)) setHeld(null);
  const lastUpdated = rule?.lastUpdated;
  const note = useCallback(
    (expression: string) => setHeld({ expression, against: lastUpdated }),
    [lastUpdated],
  );
  return { savedBaseline: held?.expression ?? null, noteSaved: note };
}

/** Display names for a rule's target groups, from whatever the list carries. */
function namesOf(rule: FormattedRule): Record<string, string> {
  const names: Record<string, string> = { ...rule.allGroupNamesMap };
  rule.groupIds.forEach((id, i) => {
    const name = rule.groupNames?.[i];
    if (name && !names[id]) names[id] = name;
  });
  return names;
}

/**
 * Wire the builder's draft to the save and create verbs.
 *
 * @param options - See {@link UseRuleConditionRunOptions}.
 */
export function useRuleConditionRun({
  rule,
  draftKey,
  drafts,
  builder,
  rules,
  prediction,
  host,
  facts,
  focusEditor,
  onSaved,
  envelopeNames,
  checkAdminTargets,
  adminTargets,
}: UseRuleConditionRunOptions): RuleConditionRun {
  const { addMany } = useSelection();
  const api = host?.api;
  const oktaOrigin = host?.oktaOrigin ?? null;
  const targetTabId = host?.targetTabId ?? null;

  const ruleId = rule?.id ?? null;
  const ruleName = rule?.name ?? '';
  const basket = useMemo(
    () => (ruleId ? ruleBasket({ id: ruleId, name: ruleName }) : EMPTY_BASKET),
    [ruleId, ruleName],
  );
  const counts = useMemo(() => countsByKind(basket), [basket]);

  const makeContext = useCallback(
    (
      report: VerbReport,
      values: Record<string, string>,
      memo: Map<string, unknown>,
    ): VerbContext => {
      // Unreachable: the gate offers nothing without a host.
      if (!api) throw new Error('No Okta tab is connected, so nothing can be saved.');
      return { basket, counts, addMany, report, api, oktaOrigin, values, memo };
    },
    [api, basket, counts, addMany, oktaOrigin],
  );
  const run = useVerbRun({ makeContext });

  /*
    The host outlives the render that built a verb — a follow-up is pressed after the
    run settles — so it reads the latest handlers through a ref.
  */
  const latest = useRef({ host, run, drafts, draftKey, onSaved, focusEditor });
  useEffect(() => {
    latest.current = { host, run, drafts, draftKey, onSaved, focusEditor };
  });
  /** The text the run in flight is saving, for the baseline once it lands. */
  const saving = useRef<string | null>(null);

  const undoHandlers = useMemo(
    () => ({ onUndone: () => latest.current.host?.onWriteSettled() }),
    [],
  );
  const undo = useRuleConditionUndo({ targetTabId, onUndone: undoHandlers.onUndone });
  const openUndo = undo.open;

  const verbHost = useMemo<RuleConditionVerbHost | null>(() => {
    if (!api) return null;
    return {
      editRule: (input) => executeRuleEdit(api, input),
      createRule: (input) => executeRuleCreate(api, input),
      settled: (settlement) => {
        const now = latest.current;
        if (settlement.stale) now.host?.onWriteSettled();
        if (!settlement.saved) return;
        // An edit moves the editor's baseline to what was saved; a create leaves the
        // new-rule slot empty again. Either way the draft is now what Okta holds.
        if (saving.current !== null) now.onSaved(saving.current);
        now.drafts.discard(now.draftKey);
      },
      act: (kind, subject) => {
        const now = latest.current;
        now.run.close();
        switch (kind) {
          case 'undo':
            if (subject.entry) openUndo(subject.entry);
            return;
          case 'resume':
          case 'activate':
            if (subject.ruleId) now.host?.onActivateRule(subject.ruleId);
            return;
          case 'review':
          case 'open-rule':
            now.host?.onWriteSettled();
            if (subject.ruleId) now.host?.onOpenRule(subject.ruleId);
            return;
          case 'back-to-edit':
            // After the closing modal hands focus back to its trigger, not before it.
            setTimeout(() => latest.current.focusEditor(), 0);
            return;
        }
      },
    };
  }, [api, openUndo]);

  const gate = builderSaveGate({
    rule,
    parseState: builder.state,
    changed: builder.hasDraft,
    expressionChanged: builder.source !== builder.baseline,
    connected: api !== undefined && targetTabId !== null,
    envelope: builder.envelope,
    adminTargets,
    facts,
  });

  const { source, baseline, envelope } = builder;
  // The byte-equal guard: a preview of other text is no preview of this one.
  const quoted = prediction && prediction.expression === source ? prediction : null;
  const { start } = run;

  const startEdit = useCallback(
    (activate: boolean) => {
      if (!rule || !verbHost) return;
      saving.current = source;
      const otherNames = (rules ?? []).filter((r) => r.id !== rule.id).map((r) => r.name);
      start(
        editRuleConditionVerb(
          {
            ruleId: rule.id,
            loaded: { name: rule.name, groupIds: rule.groupIds, expression: baseline || null },
            next: {
              expression: source,
              ...(envelope?.name !== undefined ? { name: envelope.name } : {}),
              ...(envelope?.groupIds !== undefined ? { groupIds: envelope.groupIds } : {}),
            },
            activate,
            prediction: quoted,
            names: { ...namesOf(rule), ...envelopeNames },
            takenNames: otherNames,
            checkAdminTargets,
          },
          verbHost,
          { facts },
        ),
      );
    },
    [
      rule,
      verbHost,
      source,
      baseline,
      envelope,
      quoted,
      rules,
      start,
      facts,
      envelopeNames,
      checkAdminTargets,
    ],
  );

  const startCreate = useCallback(
    (activate: boolean) => {
      if (rule || !verbHost || !envelope?.name || !envelope.groupIds) return;
      saving.current = null;
      start(
        createRuleVerb(
          {
            name: envelope.name,
            groupIds: envelope.groupIds,
            expression: source,
            activate,
            prediction: quoted,
            names: envelopeNames,
            takenNames: (rules ?? []).map((r) => r.name),
            checkAdminTargets,
          },
          verbHost,
          { facts },
        ),
      );
    },
    [
      rule,
      verbHost,
      envelope,
      source,
      quoted,
      rules,
      start,
      facts,
      envelopeNames,
      checkAdminTargets,
    ],
  );

  const offered = gate.offered;
  const withActivate = gate.offered && gate.activate;
  return {
    run,
    basket,
    gate,
    notice: gate.offered ? null : saveWithheldText(gate.reason, facts),
    ...(offered && rule ? { save: () => startEdit(false) } : {}),
    ...(withActivate && rule ? { saveAndActivate: () => startEdit(true) } : {}),
    ...(offered && !rule ? { create: () => startCreate(false) } : {}),
    ...(withActivate && !rule ? { createAndActivate: () => startCreate(true) } : {}),
    undo,
  };
}
