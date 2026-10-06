/**
 * @module guide/chapters/parts/ruleBuilder
 * @description The rule builder, as four scenes of the Rules chapter: a new
 * rule seeded from another tab, the condition as expression blocks or text, the
 * lint, and the preview.
 *
 * The builder is a rung on the Rules tab, not a tab, so it is scenes on the
 * Rules page rather than a chapter of its own (`guide/chapters.ts`). The Rules
 * chapter renders them after its own four; nothing else imports this file.
 *
 * Every frame is the builder's own leaf components, wired the way
 * `RuleBuilderView` wires them, out of the pure parts of the rung: the draft
 * store, the draft's undo history, the completions, the editor mode, the
 * envelope, the lint engine and the save gate. What the rung adds on top
 * fetches (the schema query, the org snapshot, the raw rule, the preview's
 * reads, the writes), so each is replaced by the demo org's answer to the same
 * question (`parts/ruleBuilderFixtures`). Under the frame rule
 * (`docs/guide.md`): nothing here, or anything it imports, reaches the API,
 * storage, or `chrome`.
 *
 * Every frame is poke-able. Type a name and Create appears; switch Visual and
 * Text; edit a block, then Undo edit; apply a lint's fix; pick the other person.
 * A verb that would write goes to a `noop`. No frame wears a box: none opens a
 * modal, so each stands bare at the panel's width.
 *
 * Copy about what the builder withholds reads the shipped facts
 * (`shared/rules/ruleConditionFacts`) and the save gate, so a fact recorded as
 * verified rewrites the sentence here without anyone touching this file.
 */
import React, { useCallback, useMemo, useState } from 'react';
import Scene from '../../shell/Scene';
import { Marker } from '../../shell/Callout';
import { DetailSection, FilterPill } from '../../../sidepanel/components/shared';
import ConditionEditor from '../../../sidepanel/components/rules/builder/ConditionEditor';
import RuleEnvelopeSection from '../../../sidepanel/components/rules/builder/RuleEnvelopeSection';
import RuleBuilderActionBar from '../../../sidepanel/components/rules/builder/RuleBuilderActionBar';
import RulePreviewBody from '../../../sidepanel/components/rules/builder/preview/RulePreviewBody';
import { SECTION_DESCRIPTION } from '../../../sidepanel/components/rules/builder/preview/previewCopy';
import type { BuilderPreviewView } from '../../../sidepanel/components/rules/builder/preview/useBuilderPreview';
import {
  useRuleDrafts,
  type RuleDraft,
  type RuleDraftKey,
} from '../../../sidepanel/components/rules/builder/useRuleDrafts';
import type {
  RuleBuilder,
  RuleSourceState,
} from '../../../sidepanel/components/rules/builder/useRuleBuilder';
import type { RuleLint } from '../../../sidepanel/components/rules/builder/useRuleLint';
import {
  useDraftHistory,
  useDraftHistoryControls,
} from '../../../sidepanel/components/rules/builder/useDraftHistory';
import { useExpressionSuggestions } from '../../../sidepanel/components/rules/builder/useExpressionSuggestions';
import { useConditionMode } from '../../../sidepanel/components/rules/builder/useConditionMode';
import { useRuleEnvelope } from '../../../sidepanel/components/rules/builder/useRuleEnvelope';
import {
  builderSaveGate,
  conditionEntryLabel,
  newRuleEntry,
  saveWithheldText,
} from '../../../sidepanel/components/rules/builder/ruleBuilderSave';
import { parseProblem } from '../../../sidepanel/components/rules/builder/ruleBuilderCopy';
import { conditionSaveAvailability } from '../../../sidepanel/selection/verbs/ruleCondition';
import type { AdminTargetReport } from '../../../sidepanel/selection/verbs/ruleAdminTargets';
import type { FormattedRule } from '../../../shared/types';
import { parseRuleSource } from '../../../shared/rules/ruleParser';
import { createDoc } from '../../../shared/rules/builder/document';
import { applyPatches, type TextPatch } from '../../../shared/rules/builder/patch';
import { lint, type Finding, type LintContext } from '../../../shared/rules/builder/lint';
import { conditionRestoreConsequence } from '../../../shared/rules/ruleConditionFacts';
import { DEMO_USER_PROFILE_SCHEMA } from '../../../sidepanel/demo/profileSchema';
import {
  FACTS,
  GITHUB_EXPRESSION,
  LINT_DRAFT,
  SEED_EXPRESSION,
  SEED_GROUP_ID,
  VISUAL_DRAFT,
  formattedRules,
  githubImpact,
  githubRule,
  lintContextFor,
  nameGroup,
  pinnedPeople,
  pinnedVerdict,
  scopeOutcome,
  searchDemoGroups,
  type PinnedKey,
} from './ruleBuilderFixtures';

const noop = () => {};

/** No admin roles read yet: the preflight reads only at a verb's confirm, never per pick. */
const NO_ADMIN_REPORT: AdminTargetReport = new Map();

/** Codes the envelope shows beside its own fields rather than under the condition. */
const ENVELOPE_CODES: ReadonlySet<Finding['code']> = new Set([
  'name-empty',
  'name-too-long',
  'name-taken',
  'targets-none',
  'targets-over-limit',
]);

/** Names a demo rule id a finding points at. */
const ruleNames = new Map(formattedRules.map((rule) => [rule.id, rule.name]));

/** Where a draft starts: its key, the rule it drafts against, and what is already typed. */
interface DraftSeed {
  key: RuleDraftKey;
  rule: FormattedRule | null;
  /** The text the editor started from: the rule's condition, or nothing for a new rule. */
  baseline: string;
  draft: RuleDraft;
}

/**
 * The rung's condition state, out of its pure parts: the draft store, the
 * parse, the undo history, the completions and the editor mode. The same
 * wiring `RuleBuilderView` and `useRuleBuilder` do, minus the reads.
 */
function useGuideBuilder(seed: DraftSeed) {
  const { key, baseline } = seed;
  const drafts = useRuleDrafts([[key, seed.draft]]);
  const held = drafts.get(key);
  const source = held?.source ?? baseline;
  const setSource = useCallback(
    (next: string) => drafts.write(key, next, baseline),
    [drafts, key, baseline],
  );
  const parse = useMemo(() => parseRuleSource(source), [source]);
  const state: RuleSourceState = parse.ok
    ? 'valid'
    : parse.reasonCode === 'empty'
      ? 'empty'
      : 'invalid';
  const problem = parseProblem(parse, source);
  const builder: RuleBuilder = {
    source,
    setSource,
    hasDraft: held !== undefined,
    baseline,
    envelope: held?.envelope,
    state,
    problem,
    resolveGroupName: nameGroup,
    raw: undefined,
  };
  const store = useDraftHistory();
  const history = useDraftHistoryControls({ history: store, draftKey: key, source, setSource });
  const suggestions = useExpressionSuggestions({
    source,
    setSource: history.edit,
    typeSource: history.type,
    schema: DEMO_USER_PROFILE_SCHEMA,
  });
  const mode = useConditionMode({
    drafts,
    draftKey: key,
    selectRange: suggestions.selectRange,
    edit: suggestions.edit,
    setSource: history.edit,
    source,
    state,
    textRef: suggestions.field.textareaRef,
  });
  return { key, rule: seed.rule, drafts, builder, history, suggestions, mode };
}

type GuideBuilder = ReturnType<typeof useGuideBuilder>;

/** Where the caret lands after a fix: just past the last patch's inserted text. */
function caretAfter(patches: readonly TextPatch[]): number {
  let shift = 0;
  let caret = 0;
  for (const patch of [...patches].sort((a, b) => a.start - b.start)) {
    caret = patch.start + shift + patch.text.length;
    shift += patch.text.length - (patch.end - patch.start);
  }
  return caret;
}

/**
 * The draft's condition findings, linted by the panel's own engine against the
 * demo org, with each location and fix wired to the editor. Linted on every
 * keystroke rather than once the text settles, so the findings are always for
 * the text on screen.
 */
function useGuideLint(work: GuideBuilder, ctx: LintContext): RuleLint {
  const { source } = work.builder;
  const { selectInText, edit } = work.mode;
  const findings = useMemo(
    () =>
      lint(createDoc(source), ctx).filter(
        (finding) => finding.code !== 'empty' && !ENVELOPE_CODES.has(finding.code),
      ),
    [source, ctx],
  );
  return {
    findings,
    current: true,
    lintedSource: source,
    locate: (finding) => {
      if (finding.span) selectInText(finding.span[0], finding.span[1]);
    },
    applyFix: (finding) => {
      if (!finding.fix) return;
      const patched = applyPatches(source, finding.fix.patches);
      if (patched.ok) edit(patched.text, caretAfter(finding.fix.patches));
    },
  };
}

interface ConditionFrameProps {
  work: GuideBuilder;
  ctx: LintContext;
  /** Why Save or Create is withheld, or `null` when it is offered. */
  notice: string | null;
}

/** The Condition section, wired to the guide's draft, described the way the rung describes it. */
const ConditionFrame: React.FC<ConditionFrameProps> = ({ work, ctx, notice }) => {
  const lintResult = useGuideLint(work, ctx);
  const { rule, builder, history, suggestions, mode } = work;
  const base = rule
    ? 'Okta evaluates this against every user in the org.'
    : 'The condition a new rule would evaluate against every user in the org.';
  return (
    <ConditionEditor
      description={notice ? `${base} ${notice}` : base}
      mode={mode}
      builder={{ ...builder, setSource: history.edit }}
      history={history}
      isActive={false}
      suggestions={suggestions}
      lint={lintResult}
      schema={DEMO_USER_PROFILE_SCHEMA}
      ruleNameById={(id) => ruleNames.get(id)}
    />
  );
};

/** The save gate's notice for an existing rule's draft, as the rung computes it. */
function editNotice(work: GuideBuilder): string | null {
  const { builder } = work;
  const gate = builderSaveGate({
    rule: work.rule,
    parseState: builder.state,
    changed: builder.hasDraft,
    expressionChanged: builder.source !== builder.baseline,
    connected: true,
    envelope: builder.envelope,
    facts: FACTS,
  });
  return gate.offered ? null : saveWithheldText(gate.reason, FACTS);
}

/* ------------------------------------------------------------------------ */
/* New rule                                                                  */
/* ------------------------------------------------------------------------ */

/** A new rule as Home's Build hands it over: the page's group as the target, and the built condition. */
const NEW_RULE_SEED: DraftSeed = {
  key: 'new:1',
  rule: null,
  baseline: '',
  draft: { source: SEED_EXPRESSION, mode: 'text', envelope: { groupIds: [SEED_GROUP_ID] } },
};

/**
 * The whole rung for a new rule, minus the preview: its strip, its envelope
 * and its condition. Create is offered exactly when the panel's own gate
 * offers it, so typing a name brings it onto the strip.
 */
const NewRuleFrame: React.FC = () => {
  const work = useGuideBuilder(NEW_RULE_SEED);
  const { key, drafts, builder } = work;
  const envelope = useRuleEnvelope({
    draftKey: key,
    rule: null,
    drafts,
    staged: builder.envelope,
    baseline: builder.baseline,
    resolveGroupName: nameGroup,
    isActive: true,
  });
  const lintEnvelope = useMemo(
    () => ({ name: envelope.name, groupIds: envelope.groupIds }),
    [envelope.name, envelope.groupIds],
  );
  const ctx = useMemo(() => ({ ...lintContextFor(null), envelope: lintEnvelope }), [lintEnvelope]);
  const envelopeFindings = useMemo(
    () => lint(createDoc(builder.source), ctx).filter((f) => ENVELOPE_CODES.has(f.code)),
    [builder.source, ctx],
  );
  const gate = builderSaveGate({
    rule: null,
    parseState: builder.state,
    changed: builder.hasDraft,
    connected: true,
    envelope: builder.envelope,
    facts: FACTS,
  });
  return (
    <div className="flex flex-col gap-(--sp-rung)">
      <Marker n={1} align="top">
        <RuleBuilderActionBar
          rule={null}
          getExpression={() => builder.source}
          canCopy={builder.state !== 'empty'}
          onCreate={gate.offered ? noop : undefined}
          onCreateAndActivate={gate.offered && gate.activate ? noop : undefined}
          sticky={false}
        />
      </Marker>
      <Marker n={2} align="top">
        <RuleEnvelopeSection
          isNew
          name={envelope.name}
          onNameChange={envelope.setName}
          groupIds={envelope.groupIds}
          added={envelope.added}
          removed={envelope.removed}
          nameOf={envelope.nameOf}
          onAddTarget={envelope.addTarget}
          onRemoveTarget={envelope.removeTarget}
          searchGroups={searchDemoGroups}
          findings={envelopeFindings}
          adminReport={NO_ADMIN_REPORT}
          excludedUserIds={[]}
          facts={FACTS}
        />
      </Marker>
      <Marker n={3} align="top">
        <ConditionFrame
          work={work}
          ctx={ctx}
          notice={gate.offered ? null : saveWithheldText(gate.reason, FACTS)}
        />
      </Marker>
    </div>
  );
};

/** Whether the status scope a rule reaches has been checked against a live org. */
const scopeVerified = FACTS.defaultStatusScope.state.status === 'verified';

/** The scene that opens the builder on a new rule. */
export const NewRuleScene: React.FC = () => (
  <Scene
    title="The Rule Builder"
    intro={`Rules are written in the builder, a rung of its own on the Rules tab. ${newRuleEntry().label} on the rules strip opens it empty. A group's Create feeding rule opens it with that group as the one target, and Home's Build hands over the condition your answer built as well; nothing else is filled in. This draft came from Build on On-Call - Engineering, a group managed by hand. Give it a name.`}
    legend={[
      {
        text: 'Create is on the strip only while the draft could be created: a name, at least one target group, and a condition that parses. Until then the Condition section says what is missing, once. Copy expression is always there, and copies the text exactly as written.',
      },
      {
        text: `Name counts to Okta's 50 characters. Assign to holds the targets as chips, counts to 100, and searches the org's groups to add one. ${
          scopeVerified
            ? 'Applies to states which user statuses the rule reaches.'
            : 'Applies to does not name the user statuses a rule reaches: that has not been checked against a live org, and it says so.'
        }`,
      },
      {
        text: 'The condition, as text. It completes profile attributes after user. and functions on a bare word. Text that does not parse is flagged on the field, with its line and character.',
      },
    ]}
    outro="Create opens a confirm before anything is written. Okta creates a rule Inactive, so it adds no one until it is turned on. Create & activate does both, and sits behind More, because turning a rule on adds everyone it matches and pausing it again removes no one. A created rule is recorded in the audit trail; removing it is a delete in Okta."
  >
    <NewRuleFrame />
  </Scene>
);

/* ------------------------------------------------------------------------ */
/* Visual and text                                                           */
/* ------------------------------------------------------------------------ */

/** A draft of the GitHub rule, open in visual mode, with a conditional typed since. */
const VISUAL_SEED: DraftSeed = {
  key: `rule:${githubRule.id}`,
  rule: githubRule,
  baseline: GITHUB_EXPRESSION,
  draft: { source: VISUAL_DRAFT, mode: 'visual' },
};

/** The Condition section on an existing rule's draft, in visual mode. */
const VisualFrame: React.FC = () => {
  const work = useGuideBuilder(VISUAL_SEED);
  const ctx = useMemo(() => lintContextFor(githubRule.id), []);
  return (
    <Marker n={1} align="top">
      <ConditionFrame work={work} ctx={ctx} notice={editNotice(work)} />
    </Marker>
  );
};

/** The label a rule's When card gives the way into the builder, as the gate words it. */
const entryLabel = conditionEntryLabel(githubRule.status, FACTS);

/** What saving an existing rule's changed condition rests on, said from the facts. */
const SAVE_SENTENCE = conditionSaveAvailability(FACTS).available
  ? 'Save opens a confirm that quotes what the write costs. An active rule is paused, saved and resumed, and the save is refused if the rule changed in Okta after the draft began.'
  : `Saving a changed condition onto an existing rule waits on one check against a live org: that Okta stores a changed condition exactly as sent. Until it is recorded, the Condition section says so, the strip offers Copy expression, and the way in reads ${entryLabel}. A draft that changes only the name or the targets saves now.`;

/** What undoing a saved condition does to people the rule already added, from the facts. */
const RESTORE_SENTENCE =
  FACTS.conditionEditRemovesNonMatching.state.status === 'verified'
    ? conditionRestoreConsequence(FACTS)
    : 'What happens to people the rule already added is not stated, because what Okta does with them has not been checked.';

/** The scene that shows one condition as blocks and as text. */
export const VisualTextScene: React.FC = () => (
  <Scene
    title="Visual and Text"
    intro={`To change a rule you have, open it and press ${entryLabel} on its When card. This is a draft of ${githubRule.name}: its two clauses, and a third typed since. Change a block, switch to Text, then press Undo edit.`}
    legend={[
      {
        text: (
          <>
            Visual and Text are two views of one text. A block edit rewrites only the characters
            that block covers, so switching loses nothing and every character you did not touch
            stays as you wrote it. Every group ends in + And and + Or: say which word joins the new
            condition, and the editor places the parentheses. On a group joined by the other word,
            the whole group goes in brackets with the new condition; a block’s And with… or Or with…
            brackets just that block and the new one. Groups nest, each in its own frame, and the
            conditional is a block of its own: If, then, otherwise. Text the editor does not model,
            such as number arithmetic or a function it does not know, is kept as written, says why,
            and offers Edit as text, which opens the text with it selected.
          </>
        ),
      },
      {
        text: 'Every value shows what it holds in a row above it: Text, Attribute or Function, and List where a list goes. The one it holds is pressed; tap another to open its picker in place, so a value can become an attribute in one tap. Where a value is text, Join text puts parts end to end with +, such as a first name, a space and a last name: add, move or remove parts, each its own Text, Attribute or Function.',
      },
      {
        text: 'A comparison’s operator also offers is set and is not set, for an attribute of any type. A text comparison has Ignore case: on, it compares in lower case, writing String.toLowerCase around the attribute and the value in lower case; off, it removes the wrapper and leaves the value as it is. A new condition compares an attribute, tests with a function that answers true or false, such as Starts with or Contains, and then asks which attribute the test reads, or checks membership: pick one or more groups, then Add.',
      },
      {
        text: 'Undo edit and Redo edit step through this draft in either view, and so do Cmd+Z and Shift+Cmd+Z (Ctrl on Windows). Typing folds into one step per word. Discard draft drops the draft and its steps; the draft itself stays in memory while you move around the panel, and is never saved to disk.',
      },
    ]}
    outro={`${SAVE_SENTENCE} A save that lands offers Undo, which opens the same confirm History uses, writes the previous definition back, and refuses if the rule changed in Okta since. ${RESTORE_SENTENCE}`}
  >
    <VisualFrame />
  </Scene>
);

/* ------------------------------------------------------------------------ */
/* Lint                                                                      */
/* ------------------------------------------------------------------------ */

/** A draft of the GitHub rule, open in text mode, with two things to fix. */
const LINT_SEED: DraftSeed = {
  key: `rule:${githubRule.id}`,
  rule: githubRule,
  baseline: GITHUB_EXPRESSION,
  draft: { source: LINT_DRAFT, mode: 'text' },
};

/** The Condition section on a draft with findings, in text mode. */
const LintFrame: React.FC = () => {
  const work = useGuideBuilder(LINT_SEED);
  const ctx = useMemo(() => lintContextFor(githubRule.id), []);
  return (
    <Marker n={1} align="top">
      <ConditionFrame work={work} ctx={ctx} notice={editNotice(work)} />
    </Marker>
  );
};

/** The scene that shows the lint and its fixes. */
export const LintScene: React.FC = () => (
  <Scene
    title="Lint"
    intro="The builder checks the condition as you type, against the org's profile schema, its groups and its other rules. This draft has a misspelt attribute, and leaves contractors out by group name. Press a fix."
    legend={[
      {
        text: 'Problems, then warnings, then notes. Each says what is wrong, where (line and column, which selects it in the text), and carries its fix as one button. departmnt is not in the schema, so the fix is the attribute that is.',
      },
      {
        text: "A name match changes who the rule adds whenever a group is renamed or created. With the org's complete group list in hand, the builder counts the groups the name matches today and pins the clause to their ids; without it, it prints no count and offers no pin. After the pin, notes name the rules that fill those groups, one hop out.",
      },
    ]}
    outro="Once a preview or a group walk holds users, two more checks join in: a value held in other letter cases, with exact counts and Ignore case as the fix, and a clause no user matches. They read only what the preview already holds, and say nothing without it."
  >
    <LintFrame />
  </Scene>
);

/* ------------------------------------------------------------------------ */
/* Preview                                                                   */
/* ------------------------------------------------------------------------ */

/** The group-scoped answer for the GitHub rule, worked out over Engineering's members. */
const outcome = scopeOutcome(GITHUB_EXPRESSION);

/** The preview's state: a finished group walk, re-decided for the text on screen. */
const scopeView: BuilderPreviewView = {
  kind: 'done',
  outcome,
  expression: GITHUB_EXPRESSION,
  stale: false,
  previewQuote: null,
};

/** The step-down's opening sentence, said for the numbers the walk worked out. */
const MATCH_LINE = (() => {
  const { matches, wouldBe } = outcome.stepDown;
  const group = outcome.coverage.scope?.group.name ?? 'the group';
  const read = `The walk read all ${outcome.coverage.checked} members of ${group}`;
  const matched = matches.state === 'known' ? `, and ${matches.n} match` : '';
  const below =
    wouldBe.state === 'withheld' && wouldBe.reason === 'status-scope-unverified'
      ? ' The rows below wait on which user statuses a rule reaches, which has not been checked against a live org, so each names that instead of a number.'
      : '';
  return `${read}${matched}.${below}`;
})();

/** The person switch above the pinned check. */
const PersonPicker: React.FC<{ person: PinnedKey; onPick: (key: PinnedKey) => void }> = ({
  person,
  onPick,
}) => (
  <div className="flex items-center gap-2" role="group" aria-label="Check against">
    <span className="text-xs font-medium text-neutral-600">Check against</span>
    {(Object.keys(pinnedPeople) as PinnedKey[]).map((key) => (
      <FilterPill key={key} active={person === key} onClick={() => onPick(key)}>
        {pinnedPeople[key].profile.firstName}
      </FilterPill>
    ))}
  </div>
);

/** The preview section, as the rung draws it, over a finished walk of one demo group. */
const PreviewFrame: React.FC = () => {
  const [person, setPerson] = useState<PinnedKey>('engineer');
  return (
    <div className="flex flex-col gap-(--sp-rung)">
      <PersonPicker person={person} onPick={setPerson} />
      <Marker n={1} align="top">
        <DetailSection title="Who this would catch" description={SECTION_DESCRIPTION}>
          <RulePreviewBody
            view={scopeView}
            impact={githubImpact}
            pinned={pinnedVerdict(person, GITHUB_EXPRESSION)}
            onRun={noop}
            onPickScope={noop}
            onWalkScope={noop}
            onClearScope={noop}
            onCancel={noop}
            onCheckPinned={noop}
            resolveGroupName={nameGroup}
          />
        </DetailSection>
      </Marker>
    </div>
  );
};

/** The scene that shows the preview. */
export const PreviewScene: React.FC = () => (
  <Scene
    title="Preview"
    intro="Who this would catch sits under the condition. Preview runs a user search that returns everyone the condition could match, and the panel's own evaluator decides each one. A condition no search can bound gets Preview within a group instead: pick a group, and the panel reads its members, holds them in memory only, and drops them when you leave. Every count is then a count of that group, and totals for the whole org are not stated. Both say what they will spend before you press. This is a finished walk of Engineering against the GitHub rule."
    legend={[
      {
        text: `Every count is exact, or withheld with its reason; nothing is estimated. ${MATCH_LINE} Who would join needs the target group's members, which Preview reads and a group walk reads only for the group it walked.`,
      },
      {
        text: "Under the counts: the apps that push this group and the other rules that target it, one hop out, from the org snapshot. Then the person check: pick a person and the condition is read against them clause by clause. Priya's department is misspelt in Okta, and her ledger shows the clause that fails. In the panel it is the user open in your Okta tab, loaded only when you press for it.",
      },
    ]}
    outro="A finished Preview answers for the text it read and is dropped on the next edit; a held group is decided again on every edit, at no cost, while it holds every attribute the edit reads. Who would leave is withheld unless three things hold: what Okta does with people who stop matching has been checked, Okta credits their membership to this rule, and no other active rule on the group matches them."
  >
    <PreviewFrame />
  </Scene>
);
