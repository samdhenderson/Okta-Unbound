/**
 * @module sidepanel/components/rules/builder/RuleBuilderView
 * @description The builder rung: a group-rule condition as editable text, read back
 * with its groups named, and copied out. Writes nothing to Okta.
 *
 * The header is not here — `RulesTab` feeds its one `PageHeader`
 * `ruleBuilderIdentity`, which names the rule (or says it is new). The body opens on
 * the envelope ({@link RuleEnvelopeSection}): the name the draft would save, who the
 * rule applies to, the groups it assigns to, and who it excludes — staged in the same
 * draft as the text ({@link useBuilderEnvelope}). Then **Condition**. The text lives in
 * the tab's draft store (`useRuleDrafts`), so this rung can unmount and come back
 * with the admin's text intact. Logic lives in {@link useRuleBuilder}. On an existing
 * rule the starting text is the rule as Okta holds it, read once when the rung opens
 * (`useLoadedRawRule`), so a rule the list formats without its raw condition is
 * still edited against what Okta holds.
 *
 * The editor completes as you type — profile attributes after `user.`, dialect
 * functions on a bare identifier — through {@link useExpressionSuggestions}, with the
 * list in flow beneath the field ({@link SuggestionList}). Beneath that, the draft's
 * lint findings ({@link RuleLintList}, driven by {@link useRuleLint}) about the
 * condition, each with its location and, where one exists, its fix; the envelope's
 * findings show beside the envelope's fields instead. One schema
 * query ({@link useBuilderSchema}) feeds both.
 *
 * The Condition section is {@link ConditionEditor}: the same text shown as text or
 * as expression blocks, switched by its Visual | Text toggle ({@link useConditionMode}).
 *
 * Every edit, from either editor or a lint fix, records an undo entry in the draft's
 * history ({@link useDraftHistoryControls}), which a discard or a save clears.
 *
 * The strip ({@link RuleBuilderActionBar}) holds **Save** (or **Create**), **Copy
 * expression**, **Undo edit** and **Redo edit**, and **Discard draft** behind More. Save
 * runs through {@link useBuilderSave} and the house `VerbRunner`; it is offered
 * only when `ruleBuilderSave.builderSaveGate` says so, and while it is not, the
 * Condition section states why — once, in its description. With no Okta tab connected
 * that reason is not in the description: a single warning at the top of the rung says
 * it, and no field repeats it. Copy works whatever the text, unparseable included.
 *
 * **Who this catches** follows the Condition section directly: the condition's lint
 * list belongs to the condition above it, so nothing sits between the two.
 */
import React, { useMemo, useState } from 'react';
import { AlertMessage, type GroupNameResolver } from '../../shared';
import VerbRunner from '../../selection/run/VerbRunner';
import AuditLogUndoModal from '../../AuditLogUndoModal';
import type { PreviewSummary } from '../../../selection/verbs/ruleConditionOutcome';
import type { FormattedRule } from '../../../../shared/types';
import type { OktaUserProfileSchema } from '../../../../shared/schemas/okta';
import type { RuleDraftKey, RuleDrafts } from './useRuleDrafts';
import { DISCONNECTED_NOTICE } from './ruleBuilderCopy';
import { useRuleBuilder } from './useRuleBuilder';
import { useExpressionSuggestions } from './useExpressionSuggestions';
import { useBuilderSchema } from './useBuilderSchema';
import { useRuleLint, useRuleLintContext } from './useRuleLint';
import { useConditionMode } from './useConditionMode';
import ConditionEditor from './ConditionEditor';
import RulePreviewSection, { type RulePreviewHost } from './preview/RulePreviewSection';
import type { HeldPopulation } from '../../../../shared/rules/builder/lint';
import RuleBuilderActionBar from './RuleBuilderActionBar';
import { useSavedBaseline, type RuleBuilderSaveHost } from './useRuleConditionRun';
import { useBuilderSave } from './useBuilderSave';
import { useRuleConditionFacts } from './useRuleConditionFacts';
import { isEnvelopeFinding, useBuilderEnvelope } from './useBuilderEnvelope';
import RuleEnvelopeSection from './RuleEnvelopeSection';
import { useDraftHistory, useDraftHistoryControls, type DraftHistory } from './useDraftHistory';
import { useRuleGroupSearch } from '../useRuleGroupSearch';
import { useOrgEntityIndexIfMounted } from '../../../contexts/OrgEntityIndexContext';

/** Props for {@link RuleBuilderView}. */
export interface RuleBuilderViewProps {
  /** Which draft this rung edits. */
  draftKey: RuleDraftKey;
  /** The rule being drafted against, re-resolved against the live list; `null` for a new rule. */
  rule: FormattedRule | null;
  /** The tab's draft store, which outlives this rung. */
  drafts: RuleDrafts;
  /** The tab's group-name resolver, asked after the rule's own name map. */
  resolveGroupName?: GroupNameResolver;
  /** Ask the resolver for the ids the read-back is about to print. */
  requestGroupNames?: (groupIds: readonly string[]) => void;
  /** Whether the tab is on screen; gates the name requests and the schema fetch. Defaults to `true`. */
  isActive?: boolean;
  /**
   * Fetch the org's profile schema, which names the attributes `user.` completes
   * to. Omitted when no Okta tab is connected: Okta's base attributes are offered.
   */
  getUserProfileSchema?: () => Promise<OktaUserProfileSchema | null>;
  /** The Okta org origin, which keys the cached schema and the snapshot's groups. */
  oktaOrigin?: string | null;
  /** The org's loaded group rules, which the duplicate, cascade and name lints read. */
  rules?: readonly FormattedRule[];
  /** The live Okta tab, for the preview. Omitted (a story, a test): no preview section. */
  previewHost?: RulePreviewHost;
  /** The write side, for Save and Create. Omitted: the rung drafts and copies only. */
  saveHost?: RuleBuilderSaveHost;
  /** Pin the strip below the header. Defaults to `true`; pass `false` in a story. */
  sticky?: boolean;
  /**
   * The tab's draft undo history, which outlives this rung so each draft keeps its
   * own. Omitted (a story, a test): the rung holds one for its own life.
   */
  history?: DraftHistory;
}

/**
 * The builder rung.
 *
 * @param props - See {@link RuleBuilderViewProps}.
 */
const RuleBuilderView: React.FC<RuleBuilderViewProps> = ({
  draftKey,
  rule,
  drafts,
  resolveGroupName: resolveFromHost,
  requestGroupNames,
  isActive = true,
  getUserProfileSchema,
  oktaOrigin,
  rules,
  previewHost,
  saveHost,
  sticky = true,
  history: tabHistory,
}) => {
  const facts = useRuleConditionFacts();
  const { savedBaseline, noteSaved } = useSavedBaseline(rule);
  const connected = saveHost !== undefined && saveHost.targetTabId !== null;
  // Every picker on the rung: the snapshot when its groups are walked, else `q=`.
  const searchGroups = useRuleGroupSearch({
    searchGroups: connected ? saveHost.api.searchGroups : undefined,
    oktaOrigin,
    index: useOrgEntityIndexIfMounted(),
  });
  const builder = useRuleBuilder({
    draftKey,
    rule,
    drafts,
    resolveGroupName: resolveFromHost,
    requestGroupNames,
    isActive,
    savedBaseline,
    getRawGroupRule: connected ? saveHost.api.getRawGroupRule : undefined,
  });
  const { source, state } = builder;
  const { envelope, admin, adminTargets, lintEnvelope, excludedUserIds } = useBuilderEnvelope({
    draftKey,
    rule,
    drafts,
    builder,
    saveHost,
    requestGroupNames,
    isActive,
  });
  const ownHistory = useDraftHistory();
  const history = useDraftHistoryControls({
    history: tabHistory ?? ownHistory,
    draftKey,
    source,
    setSource: builder.setSource,
  });
  // Every editor write below records an undo entry; keystrokes fold (`history.type`).
  const editor = { ...builder, setSource: history.edit };
  const schema = useBuilderSchema({ getUserProfileSchema, oktaOrigin, isActive });
  const suggestions = useExpressionSuggestions({
    source,
    setSource: history.edit,
    typeSource: history.type,
    schema,
  });
  const mode = useConditionMode({
    drafts,
    draftKey,
    selectRange: suggestions.selectRange,
    edit: suggestions.edit,
    setSource: history.edit,
    source,
    state,
    textRef: suggestions.field.textareaRef,
  });
  // The users the preview holds, for the data-backed lints. React state only.
  const [population, setPopulation] = useState<HeldPopulation | null>(null);
  const lintContext = useRuleLintContext({
    schema,
    rules,
    rule,
    oktaOrigin,
    envelope: lintEnvelope,
    population,
  });
  const lint = useRuleLint(source, lintContext, {
    selectRange: mode.selectInText,
    edit: mode.edit,
  });
  const envelopeFindings = lint.findings.filter(isEnvelopeFinding);
  const conditionFindings = lint.findings.filter((finding) => !isEnvelopeFinding(finding));
  const pageUser = previewHost?.pageUser ?? null;
  const ruleNames = useMemo(() => new Map(rules?.map((r) => [r.id, r.name])), [rules]);
  const [prediction, setPrediction] = useState<PreviewSummary | null>(null);
  const { saving, disconnected, description } = useBuilderSave({
    rule,
    draftKey,
    drafts,
    builder,
    rules,
    prediction,
    host: saveHost,
    facts,
    focusEditor: mode.focus,
    envelopeNames: envelope.names,
    checkAdminTargets: admin.check,
    adminTargets,
    noteSaved,
    clearHistory: history.clear,
  });

  const discardDraft = builder.hasDraft
    ? () => {
        drafts.discard(draftKey);
        history.clear();
      }
    : undefined;

  return (
    <div className="space-y-(--sp-rung)">
      {disconnected && <AlertMessage message={{ text: DISCONNECTED_NOTICE, type: 'warning' }} />}

      <RuleBuilderActionBar
        rule={rule}
        getExpression={() => source}
        canCopy={state !== 'empty'}
        onSave={saving.save}
        onSaveAndActivate={saving.saveAndActivate}
        onCreate={saving.create}
        onCreateAndActivate={saving.createAndActivate}
        onUndo={history.canUndo ? history.undo : undefined}
        onRedo={history.canRedo ? history.redo : undefined}
        onDiscard={discardDraft}
        isRunning={saving.run.stage === 'running'}
        sticky={sticky}
      />

      {saving.undo.notice && (
        <AlertMessage message={saving.undo.notice} onDismiss={saving.undo.dismissNotice} />
      )}

      <RuleEnvelopeSection
        isNew={rule === null}
        name={envelope.name}
        onNameChange={envelope.setName}
        groupIds={envelope.groupIds}
        added={envelope.added}
        removed={envelope.removed}
        nameOf={envelope.nameOf}
        onAddTarget={envelope.addTarget}
        onRemoveTarget={envelope.removeTarget}
        searchGroups={searchGroups}
        findings={envelopeFindings}
        adminReport={admin.report}
        excludedUserIds={excludedUserIds}
        resolveUserName={(id) => (pageUser?.userId === id ? pageUser.userName : undefined)}
        facts={facts}
      />

      <ConditionEditor
        description={description}
        mode={mode}
        builder={editor}
        history={history}
        isActive={isActive}
        suggestions={suggestions}
        lint={{ ...lint, findings: conditionFindings }}
        schema={schema}
        searchGroups={searchGroups}
        ruleNameById={(id) => ruleNames.get(id)}
      />

      {previewHost && (
        <RulePreviewSection
          {...previewHost}
          source={source}
          rule={rule}
          isActive={isActive}
          oktaOrigin={oktaOrigin}
          resolveGroupName={builder.resolveGroupName}
          searchGroups={searchGroups}
          onSummaryChange={setPrediction}
          onPopulationChange={setPopulation}
        />
      )}

      <VerbRunner run={saving.run} basket={saving.basket} />
      <AuditLogUndoModal {...saving.undo.modal} />
    </div>
  );
};

export default RuleBuilderView;
