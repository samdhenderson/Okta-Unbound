/**
 * @module sidepanel/components/entityActivity/ActivitySentence
 * @description One event's sentence: literal text, and each entity it names as a link to
 * that entity's page when the event carried its id.
 *
 * @remarks
 * - Pure render. An entity the event did not name reads as muted italic words. That is a
 *   stated absence, never a chip (`EntityLink`'s non-answer register).
 *
 * @see docs/activity.md
 */
import React from 'react';
import { EntityLink } from '../shared';
import type { Sentence } from '../../activity/activitySentences';

/** Props for {@link ActivitySentence}. */
export interface ActivitySentenceProps {
  sentence: Sentence;
}

/** The sentence, inline. */
const ActivitySentence: React.FC<ActivitySentenceProps> = ({ sentence }) => (
  <>
    {sentence.map((part, index) => {
      if (typeof part === 'string') return <React.Fragment key={index}>{part}</React.Fragment>;
      if (part.id === null) {
        return (
          <span key={index} className="italic text-neutral-600">
            {part.name}
          </span>
        );
      }
      return (
        <span key={index} className="inline-flex max-w-full align-middle">
          <EntityLink type={part.type} id={part.id} name={part.name} />
        </span>
      );
    })}
  </>
);

export default ActivitySentence;
