/**
 * @module sidepanel/components/rules/builder/ConditionEditor
 * @description The builder rung's **Condition** section: the condition as text or
 * as sentence rows ({@link SentenceEditor}), switched by a Visual | Text
 * toggle at the section's top right.
 *
 * Both editors edit one source text — text is the source of truth — so switching
 * never loses or rewrites a byte. The mode is held in the tab's draft store
 * ({@link useConditionMode}). Beneath either editor sit the lint findings
 * ({@link RuleLintList}); a finding's location, like kept text's **Edit in Text**,
 * opens the text editor with its span selected. In visual mode a finding whose
 * span lies in a row shows under that row instead, so the list holds the rest.
 *
 * The card's header is an `Eyebrow` "Condition" on the left and the shared `Tabs`
 * (Visual | Text) on the right; keyboard and ARIA are the tablist's.
 *
 * Text mode is the `Textarea` alone, with its completions and the lint list: no
 * read-back and no length line. A parse status shows only on failure, as the
 * field's error with its line and character. While the text does not parse,
 * **Restore the last version that parsed** and the line "Visual comes back once the
 * text parses." sit under the field, and the Visual tab stands down.
 *
 * **Why the Visual tab is `aria-disabled`, not `disabled`.** It stands down with a
 * reason ("Fix the text first. Visual can only show text that parses."), and the
 * house rule is that such a control stays focusable so the reason is reachable by
 * keyboard and screen reader (`docs/ux-guidelines.md`). `Tabs` supports this through
 * `TabItem.unavailableReason`: the tab keeps its place in the tab order, carries the
 * reason as its description, and selecting it does nothing. The gate itself is
 * {@link useConditionMode}'s, so no path other than the tab strip can switch to
 * Visual on text that does not parse.
 *
 * Visual mode's footer is a disclosure, **Expression · N chars**, that shows the
 * raw text read-only, with its validity word.
 *
 * Every edit lands in the draft's undo history ({@link useDraftHistoryControls}).
 * Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z (or Ctrl+Y) step through it in either mode
 * ({@link useUndoShortcuts}). The Undo, Redo and Discard verbs live in the rung's
 * action bar, not here.
 */
import React, { useId, useMemo, useRef, useState } from 'react';
import {
  Button,
  DetailSection,
  Eyebrow,
  RuleExpressionText,
  Tabs,
  Textarea,
  TextLink,
  type TabItem,
} from '../../shared';
import type { OktaUserProfileSchema } from '../../../../shared/schemas/okta';
import { attributesFromSchema } from '../../../../shared/rules/builder/suggest';
import { createDoc } from '../../../../shared/rules/builder/document';
import { userProfileTypes } from '../../../../shared/rules/builder/tree/schema';
import { pluralize } from '../../../../shared/utils/plural';
import type { RuleBuilder, RuleSourceState } from './useRuleBuilder';
import type { ExpressionSuggestions } from './useExpressionSuggestions';
import type { RuleLint } from './useRuleLint';
import type { ConditionMode } from './useConditionMode';
import type { RuleDraftMode } from './useRuleDrafts';
import type { DraftHistoryControls } from './useDraftHistory';
import { useUndoShortcuts } from './useUndoShortcuts';
import SuggestionList from './SuggestionList';
import RuleLintList from './RuleLintList';
import type { GroupHit } from '../RuleTargetPicker';
import SentenceEditor from './sentence/SentenceEditor';
import { anchorFindings } from './sentence/lintAnchors';

/** Props for {@link ConditionEditor}. */
export interface ConditionEditorProps {
  /** The section's description — what the condition is, and why Save is withheld when it is. */
  description: string;
  /** The editor mode and its hand-offs. */
  mode: ConditionMode;
  /** The draft text, its parse, and its group-name resolver. Its setter records an undo entry. */
  builder: RuleBuilder;
  /** The draft's undo history: the shortcuts and visual keystrokes. */
  history: DraftHistoryControls;
  /** Whether the rung is on screen; only then is Cmd/Ctrl+Z with nothing focused the editor's. */
  isActive: boolean;
  /** The text editor's completions and field handle. */
  suggestions: ExpressionSuggestions;
  /** The draft's lint findings and their actions. */
  lint: RuleLint;
  /** The org's profile schema, which names visual mode's attributes and their types. */
  schema: OktaUserProfileSchema | null;
  /**
   * The org's group search (`GET /api/v1/groups?q=`), through the scheduler path.
   * Omitted (no Okta tab, a story, the guide): visual mode adds no membership by picking.
   */
  searchGroups?: (query: string) => Promise<GroupHit[]>;
  /** Names a rule id a finding points at. */
  ruleNameById: (ruleId: string) => string | undefined;
}

/** The footer's word for each parse state, and its colour token. */
const stateWord: Record<RuleSourceState, string> = {
  empty: 'Empty',
  valid: 'Parses',
  invalid: 'Does not parse',
};

const stateTone: Record<RuleSourceState, string> = {
  empty: 'text-neutral-600',
  valid: 'text-success-text',
  invalid: 'text-danger-text',
};

const MODE_LABEL: Record<RuleDraftMode, string> = { visual: 'Visual', text: 'Text' };

/** Why the Visual tab stands down while the text does not parse. */
const VISUAL_BLOCKED = 'Fix the text first. Visual can only show text that parses.';

/** The tab strip's tabs, Visual standing down when the text does not parse. */
function modeTabs(visualAvailable: boolean): TabItem[] {
  return (['visual', 'text'] as const).map((key) => ({
    key,
    label: MODE_LABEL[key],
    unavailableReason: key === 'visual' && !visualAvailable ? VISUAL_BLOCKED : undefined,
  }));
}

/** The validity word, coloured by state. */
const StateWord: React.FC<{ state: RuleSourceState }> = ({ state }) => (
  <span className={`font-medium ${stateTone[state]}`}>{stateWord[state]}</span>
);

/** Visual mode's footer: the raw text behind a disclosure, with its length and validity. */
const ExpressionFooter: React.FC<{ builder: RuleBuilder }> = ({ builder }) => {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const { source, state } = builder;
  return (
    <div className="mt-(--sp-card) space-y-2">
      <div className="flex flex-wrap items-center gap-1 text-xs text-neutral-600">
        <Button
          variant="ghost"
          size="xs"
          icon={open ? 'chevron-down' : 'chevron-right'}
          expanded={open}
          controls={bodyId}
          onClick={() => setOpen((was) => !was)}
        >
          {`Expression · ${pluralize(source.length, 'char')}`}
        </Button>
        <span aria-hidden="true">·</span>
        <StateWord state={state} />
      </div>
      <div id={bodyId} hidden={!open}>
        {open &&
          (source.trim() === '' ? (
            <p className="text-sm text-neutral-600">No condition text yet.</p>
          ) : (
            <RuleExpressionText text={source} resolveGroupName={builder.resolveGroupName} />
          ))}
      </div>
    </div>
  );
};

/**
 * The Condition section, in text or visual mode.
 *
 * @param props - See {@link ConditionEditorProps}.
 */
const ConditionEditor: React.FC<ConditionEditorProps> = ({
  description,
  mode,
  builder,
  history,
  isActive,
  suggestions,
  lint,
  schema,
  searchGroups,
  ruleNameById,
}) => {
  const { source, state } = builder;
  const rootRef = useRef<HTMLDivElement>(null);
  useUndoShortcuts(rootRef, history, isActive);
  const doc = useMemo(() => createDoc(source), [source]);
  const attributes = useMemo(() => ({ user: attributesFromSchema(schema) }), [schema]);
  const types = useMemo(() => (schema ? userProfileTypes(schema) : undefined), [schema]);
  const visual = mode.mode === 'visual';
  const { findings, lintedSource, current, applyFix } = lint;
  const sentenceLint = useMemo(
    () => ({ findings, lintedSource, current, onFix: applyFix }),
    [findings, lintedSource, current, applyFix],
  );
  // In visual mode the rows show the findings that lie in them; the list keeps the rest.
  const listed = useMemo(
    () =>
      visual ? anchorFindings(findings, lintedSource, 'groupRule', types).unanchored : findings,
    [visual, findings, lintedSource, types],
  );

  const tabs = useMemo(() => modeTabs(mode.visualAvailable), [mode.visualAvailable]);

  return (
    <div ref={rootRef}>
      <DetailSection>
        <div className="flex items-end justify-between gap-x-3">
          <Eyebrow as="h3" className="pb-2">
            Condition
          </Eyebrow>
          <Tabs
            tabs={tabs}
            activeKey={mode.mode}
            onChange={(key) => mode.setMode(key as RuleDraftMode)}
            ariaLabel="Condition editor mode"
          />
        </div>
        <p className="mt-2 mb-3 text-xs text-neutral-600">{description}</p>
        {visual ? (
          <SentenceEditor
            doc={doc}
            surface="groupRule"
            schema={types}
            attributes={attributes}
            onPatch={builder.setSource}
            onTypePatch={history.type}
            searchGroups={searchGroups}
            resolveGroupName={builder.resolveGroupName}
            onEditAsText={([start, end]) => mode.selectInText(start, end)}
            problem={builder.problem ?? undefined}
            rootRef={mode.visualRef}
            lint={sentenceLint}
          />
        ) : (
          <>
            <Textarea
              mono
              rows={8}
              ariaLabel="Condition expression"
              value={source}
              {...suggestions.field}
              placeholder='user.department == "Engineering"'
              error={builder.problem ?? undefined}
            />
            {state === 'invalid' && (
              <p className="mt-1 text-xs text-neutral-600">
                {mode.lastParsed !== null && (
                  <>
                    <TextLink size="sm" onClick={mode.restoreLastParsed}>
                      Restore the last version that parsed
                    </TextLink>{' '}
                  </>
                )}
                Visual comes back once the text parses.
              </p>
            )}
            <SuggestionList {...suggestions.list} />
          </>
        )}
        <RuleLintList
          findings={listed}
          source={lint.lintedSource}
          current={lint.current}
          onLocate={lint.locate}
          onFix={lint.applyFix}
          resolveGroupName={builder.resolveGroupName}
          ruleNameById={ruleNameById}
        />

        {visual && <ExpressionFooter builder={builder} />}
      </DetailSection>
    </div>
  );
};

export default ConditionEditor;
