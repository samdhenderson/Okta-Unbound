/**
 * @module sidepanel/components/rules/builder/sentence/SentenceStoryHarness
 * @description The sentence editor's story harness. It holds the text the way
 * the builder's draft would, mounts {@link SentenceEditor} over it, and prints
 * the current text under the editor, so a story shows which bytes an edit
 * changed (`data-testid="source"`).
 */
import React, { useMemo, useState } from 'react';
import { createDoc, editDoc } from '../../../../../shared/rules/builder/document';
import type { Finding } from '../../../../../shared/rules/builder/lint';
import SentenceEditor, { type SentenceEditorProps } from './SentenceEditor';
import {
  resolveSentenceGroup,
  searchSentenceGroups,
  SENTENCE_ATTRIBUTES,
  sentenceTypes,
} from './sentenceStoryFixtures';

/** Props for {@link SentenceHarness}. */
export type SentenceHarnessProps = Partial<
  Omit<SentenceEditorProps, 'doc' | 'onPatch' | 'lint'>
> & {
  /** The text the story starts from. */
  initial: string;
  /** Findings of the lint, as linted from `initial`; their fixes patch the text. */
  findings?: readonly Finding[];
};

/**
 * The editor over local text, with the text printed under it.
 *
 * @param props - See {@link SentenceHarnessProps}.
 */
export const SentenceHarness: React.FC<SentenceHarnessProps> = ({
  initial,
  findings,
  ...props
}) => {
  const [source, setSource] = useState(initial);
  const doc = useMemo(() => createDoc(source), [source]);
  return (
    <div className="space-y-(--sp-card)">
      <SentenceEditor
        doc={doc}
        surface="groupRule"
        schema={sentenceTypes}
        attributes={SENTENCE_ATTRIBUTES}
        searchGroups={searchSentenceGroups}
        resolveGroupName={resolveSentenceGroup}
        onPatch={setSource}
        onEditAsText={() => undefined}
        lint={
          findings && {
            findings,
            lintedSource: initial,
            current: source === initial,
            onFix: (finding) => {
              const edit = finding.fix && editDoc(doc, finding.fix.patches);
              if (edit?.ok) setSource(edit.doc.source);
            },
          }
        }
        {...props}
      />
      <p className="font-mono text-xs break-all text-neutral-600" data-testid="source">
        {source === '' ? '(empty)' : source}
      </p>
    </div>
  );
};
