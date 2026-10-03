/**
 * @module sidepanel/components/home/ask/FindAnswerView
 * @description A settled Find: how many users hold the value exactly, then the
 * users themselves, each opening their detail.
 *
 * A search that did not finish lists the matches it read, under a headline
 * that states no total.
 */
import React, { useId, useState } from 'react';
import AnswerHeadline from './AnswerHeadline';
import EntityLink from '../../shared/EntityLink';
import Button from '../../shared/Button';
import { findText } from '../../../ask/copy';
import type { FindAnswer } from '../../../ask/answers';

/** Props for {@link FindAnswerView}. */
export interface FindAnswerViewProps {
  /** The answer. */
  answer: FindAnswer;
}

/** How many users show before the rest are asked for. */
const USER_PREVIEW = 24;

/**
 * Render a Find answer.
 *
 * @param props - See {@link FindAnswerViewProps}.
 */
const FindAnswerView: React.FC<FindAnswerViewProps> = ({ answer }) => {
  const [all, setAll] = useState(false);
  const listId = useId();
  const { headline, lines } = findText(answer);
  const { users } = answer;
  const shown = all ? users : users.slice(0, USER_PREVIEW);
  return (
    <div className="space-y-3">
      <AnswerHeadline headline={headline} lines={lines} />
      {users.length > 0 && (
        <ul id={listId} aria-label="Matching users" className="flex flex-wrap gap-1.5">
          {shown.map((user) => (
            <li key={user.id} className="max-w-full">
              <EntityLink type="user" id={user.id} name={user.name} />
            </li>
          ))}
        </ul>
      )}
      {/* A toggle, not a one-way link, so the focused control never unmounts. */}
      {users.length > USER_PREVIEW && (
        <Button
          variant="link"
          size="xs"
          expanded={all}
          controls={listId}
          onClick={() => setAll(!all)}
        >
          {all ? 'Show fewer' : `Show all ${users.length.toLocaleString()}`}
        </Button>
      )}
    </div>
  );
};

export default FindAnswerView;
