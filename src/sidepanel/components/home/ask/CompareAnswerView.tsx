/**
 * @module sidepanel/components/home/ask/CompareAnswerView
 * @description A settled Compare: the headline, then what each user holds that
 * the other does not, each entry opening where it lives.
 *
 * App lists appear only on a complete answer — the incomplete branch of
 * {@link CompareAnswer} carries none to show.
 */
import React, { useState } from 'react';
import AnswerHeadline from './AnswerHeadline';
import EntityLink from '../../shared/EntityLink';
import Eyebrow from '../../shared/Eyebrow';
import Button from '../../shared/Button';
import { compareText } from '../../../ask/copy';
import type { CompareAnswer } from '../../../ask/answers';
import type { EntityRef } from '../../../ask/slots';

/** Props for {@link CompareAnswerView}. */
export interface CompareAnswerViewProps {
  /** The answer. */
  answer: CompareAnswer;
}

/** How many entries a list shows before it asks to show the rest. */
const LIST_PREVIEW = 12;

/** One "only X has these" list; omitted when empty, since the headline already says none. */
const OnlyList: React.FC<{ title: string; refs: EntityRef[] }> = ({ title, refs }) => {
  const [expanded, setExpanded] = useState(false);
  if (refs.length === 0) return null;
  const shown = expanded ? refs : refs.slice(0, LIST_PREVIEW);
  return (
    <div className="space-y-1.5">
      <Eyebrow as="h3">{title}</Eyebrow>
      <ul className="flex flex-wrap gap-1.5">
        {shown.map((ref) => (
          <li key={ref.id} className="max-w-full">
            <EntityLink type={ref.kind} id={ref.id} name={ref.name} />
          </li>
        ))}
      </ul>
      {refs.length > shown.length && (
        <Button variant="link" size="xs" onClick={() => setExpanded(true)}>
          Show all {refs.length.toLocaleString()}
        </Button>
      )}
    </div>
  );
};

/**
 * Render a Compare answer.
 *
 * @param props - See {@link CompareAnswerViewProps}.
 */
const CompareAnswerView: React.FC<CompareAnswerViewProps> = ({ answer }) => {
  const { headline, lines } = compareText(answer);
  const { a, b, groups } = answer;
  return (
    <div className="space-y-3">
      <AnswerHeadline headline={headline} lines={lines} />
      <OnlyList title={`Groups only ${a.name} is in`} refs={groups.onlyA} />
      <OnlyList title={`Groups only ${b.name} is in`} refs={groups.onlyB} />
      {answer.completeness === 'complete' && (
        <>
          <OnlyList title={`Apps only ${a.name} has`} refs={answer.apps.onlyA} />
          <OnlyList title={`Apps only ${b.name} has`} refs={answer.apps.onlyB} />
        </>
      )}
    </div>
  );
};

export default CompareAnswerView;
