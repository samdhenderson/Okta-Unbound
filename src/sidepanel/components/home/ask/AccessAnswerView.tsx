/**
 * @module sidepanel/components/home/ask/AccessAnswerView
 * @description A settled Access: yes with how it was granted, no with every
 * way in, or a named reason it was not answered.
 */
import React from 'react';
import AnswerHeadline from './AnswerHeadline';
import AccessPathList from './AccessPathList';
import { accessText } from '../../../ask/copy';
import type { AccessAnswer } from '../../../ask/answers';

/** Props for {@link AccessAnswerView}. */
export interface AccessAnswerViewProps {
  /** The answer. */
  answer: AccessAnswer;
}

/**
 * Render an Access answer.
 *
 * @param props - See {@link AccessAnswerViewProps}.
 */
const AccessAnswerView: React.FC<AccessAnswerViewProps> = ({ answer }) => {
  const { headline, lines } = accessText(answer);
  return (
    <div className="space-y-3">
      <AnswerHeadline headline={headline} lines={lines} />
      {answer.outcome.kind === 'no' && (
        <AccessPathList user={answer.user} paths={answer.outcome.paths} />
      )}
    </div>
  );
};

export default AccessAnswerView;
