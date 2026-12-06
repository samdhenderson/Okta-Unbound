/**
 * @module sidepanel/components/rules/builder/sentence/SentenceEditor
 * @description The rule builder's visual editor: an expression read as sentences ("Users who
 * match [all ▾] of:", then one row per condition on the group's rail), wired to the sentence
 * lens (`shared/rules/builder/sentence`) by {@link useSentenceEditing}.
 *
 * @remarks
 * - Text stays the source of truth: every edit is a patch to the document's text, written
 *   back through `onPatch`, so bytes no edit touched never change.
 * - The surface decides the root line and the shape (`SURFACE_PRESENTATION`): a group rule is
 *   a condition; a profile mapping is a value, or a condition with **Use** and **Otherwise
 *   use** rows.
 * - Groups indent `MAX_INDENT_DEPTH` levels. A deeper one folds to one tile and opens on its
 *   own, with a breadcrumb back out, so a 360px panel never scrolls sideways.
 * - One line at the foot says what the last edit did.
 *
 * @see docs/rule-builder.md
 */
import React, { useCallback, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { Eyebrow, type GroupNameResolver } from '../../../shared';
import type { Surface } from '../../../../../shared/rules/dialect/catalog';
import type { RuleDoc } from '../../../../../shared/rules/builder/document';
import type { Finding } from '../../../../../shared/rules/builder/lint';
import { findGroup } from '../../../../../shared/rules/builder/sentence/editKit';
import type { SentenceGroup } from '../../../../../shared/rules/builder/sentence/types';
import type { AttributeTypeLookup } from '../../../../../shared/rules/builder/tree/types';
import type { Span } from '../../../../../shared/rules/ruleParser';
import type { GroupHit } from '../../RuleTargetPicker';
import { attributeChoices, attributeLookup, type AttributeOptions } from './attributeChoices';
import FocusBreadcrumb from './FocusBreadcrumb';
import { GroupBody, GroupRow, ModeSelect } from './GroupRows';
import { anchorFindings, NO_FINDINGS } from './lintAnchors';
import { MappingRow } from './MappingRows';
import { KeptRow } from './OtherRows';
import { RootNotes } from './RowNotes';
import { sentenceActions } from './sentenceActions';
import { SentenceContext, type SentenceContextValue } from './sentenceContext';
import { eyebrowText, FOLD_TEXT, SENTENCE_TEXT, SURFACE_PRESENTATION } from './sentenceLabels';
import StatusLine from './StatusLine';
import { useBlockFocus } from './useBlockFocus';
import { useFocusedView } from './useFocusedView';
import { useSentenceDrag } from './useSentenceDrag';
import { useSentenceEditing } from './useSentenceEditing';

/** The lint, passed through to the rows its findings lie in. */
export interface SentenceLint {
  /** The findings. */
  readonly findings: readonly Finding[];
  /** The text they were linted from. **Untrusted.** */
  readonly lintedSource: string;
  /** Whether that is still the editor's text; fixes wait until it is. */
  readonly current: boolean;
  /** Apply a finding's fix. */
  readonly onFix: (finding: Finding) => void;
}

/** Props for {@link SentenceEditor}. */
export interface SentenceEditorProps {
  /** The document, from `createDoc(source)`. Its text is **untrusted**. */
  doc: RuleDoc;
  /** The surface the expression is written for; decides sources, functions, shape and root line. */
  surface: Surface;
  /** Attribute types from the org's schema, when loaded. With it, an attribute it lacks is flagged. */
  schema?: AttributeTypeLookup;
  /** The attributes the pickers list, per source. */
  attributes: AttributeOptions;
  /** Write the patched text. This is the builder's draft-writing setter. */
  onPatch: (next: string) => void;
  /** Write a value's keystroke, which the draft history may fold. Omitted: `onPatch`. */
  onTypePatch?: (next: string) => void;
  /** The org's group search (`GET /api/v1/groups?q=`). Omitted, no group is added by picking. */
  searchGroups?: (query: string) => Promise<GroupHit[]>;
  /** Names a group id; an id it does not name is shown as the id. */
  resolveGroupName?: GroupNameResolver;
  /** Kept text's **Edit in Text**: show the text editor with this span selected. */
  onEditAsText: (span: Span) => void;
  /** Why the text does not parse, shown on the kept tile. Absent when it parses. */
  problem?: string;
  /** The editor's container, for a caller that moves focus into it. */
  rootRef?: RefObject<HTMLDivElement | null>;
  /** The lint, whose findings show under the rows they lie in. */
  lint?: SentenceLint;
  /** The attribute a profile mapping writes, named in the eyebrow. **Untrusted.** */
  mappingTarget?: string;
}

/** The root line: "Users who match [all ▾] of:", or "Match" in a focused view. */
const RootLine: React.FC<{ group: SentenceGroup; phrase: string }> = ({ group, phrase }) => (
  <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-neutral-900">
    <span>{phrase}</span>
    <ModeSelect group={group} />
    <span>{SENTENCE_TEXT.of}</span>
  </div>
);

/** A condition: its root line and its rows. */
const ConditionBlock: React.FC<{ group: SentenceGroup; phrase: string }> = ({ group, phrase }) => (
  <div className="flex min-w-0 flex-col gap-1">
    <RootLine group={group} phrase={phrase} />
    <RootNotes group={group} />
    <GroupBody group={group} depth={1} label={phrase} />
  </div>
);

/**
 * The sentence editor.
 */
const SentenceEditor: React.FC<SentenceEditorProps> = ({
  doc,
  surface,
  schema,
  attributes,
  onPatch,
  onTypePatch,
  searchGroups,
  resolveGroupName,
  onEditAsText,
  problem,
  rootRef,
  lint,
  mappingTarget,
}) => {
  const lookup = useMemo(() => attributeLookup(schema, attributes), [schema, attributes]);
  const editing = useSentenceEditing(
    doc,
    { setSource: onPatch, typeSource: onTypePatch },
    { surface, schema, lookup, onEditAsText },
  );
  const ownRef = useRef<HTMLDivElement>(null);
  const root = rootRef ?? ownRef;
  useBlockFocus(root, editing);
  const helpId = useId();
  const [picked, setPicked] = useState<ReadonlyMap<string, string>>(new Map());
  const { focused, open, back } = useFocusedView(editing, root);
  const top = focused ?? undefined;
  const actions = sentenceActions(editing, top);
  const drag = useSentenceDrag(actions.relocate);
  const choices = useMemo(
    () => attributeChoices(attributes, surface, schema),
    [attributes, surface, schema],
  );
  const anchored = useMemo(
    () => (lint ? anchorFindings(lint.findings, lint.lintedSource, surface, schema) : NO_FINDINGS),
    [lint, surface, schema],
  );

  const rememberGroup = useCallback(
    (id: string, name: string) => setPicked((was) => new Map(was).set(id, name)),
    [],
  );
  const resolve = useCallback<GroupNameResolver>(
    (id) => resolveGroupName?.(id) ?? picked.get(id),
    [resolveGroupName, picked],
  );
  const context: SentenceContextValue = {
    editing,
    actions,
    offer: editing.ctx,
    choices,
    resolveGroupName: resolve,
    searchGroups,
    rememberGroup,
    drag,
    lint: lint && { anchored, current: lint.current, onFix: lint.onFix, resolveGroupName: resolve },
    top,
    openGroup: open,
    renderGroup: (placed, depth) => <GroupRow placed={placed} depth={depth} />,
    helpId,
  };

  const { sentence } = editing;
  const { rootPhrase } = SURFACE_PRESENTATION[surface];
  let body: React.ReactNode;
  if (focused) {
    const group = findGroup(sentence, focused)?.item;
    body = group && <ConditionBlock group={group} phrase={FOLD_TEXT.match} />;
  } else if (sentence.shape === 'condition') {
    body = <ConditionBlock group={sentence.root} phrase={rootPhrase} />;
  } else if (sentence.shape === 'conditional-value') {
    body = (
      <>
        <ConditionBlock group={sentence.condition} phrase={rootPhrase} />
        <MappingRow which="use" value={sentence.use} />
        <MappingRow which="otherwise" value={sentence.otherwise} />
      </>
    );
  } else if (sentence.shape === 'value') {
    body = <MappingRow which="use" value={sentence.value} />;
  } else {
    body = (
      <ul aria-label={SURFACE_PRESENTATION[surface].eyebrow}>
        <KeptRow placed={{ item: sentence.kept, index: 0 }} />
      </ul>
    );
  }

  return (
    <div ref={root} className="flex min-w-0 flex-col gap-(--sp-field)">
      <SentenceContext.Provider value={context}>
        <Eyebrow as="div">{eyebrowText(surface, mappingTarget)}</Eyebrow>
        {focused && <FocusBreadcrumb sentence={sentence} focused={focused} onOpen={back} />}
        {body}
        {problem && sentence.shape === 'unparseable' && (
          <p className="text-xs text-danger-text">{problem}</p>
        )}
        <p id={helpId} className="text-xs text-neutral-600">
          {SENTENCE_TEXT.keyboardHelp}
        </p>
        <StatusLine text={editing.status} />
      </SentenceContext.Provider>
    </div>
  );
};

export default SentenceEditor;
