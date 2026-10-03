/**
 * @module sidepanel/components/home/ask/AnswerHeadline
 * @description An answer's headline, written in word by word, and the lines
 * beneath it.
 *
 * The words are real text in one paragraph, so a screen reader hears the whole
 * sentence at once; only the paint is staggered. Under reduced motion the
 * stagger is zeroed by the motion layer and the sentence simply appears.
 */
import React from 'react';

/** Props for {@link AnswerHeadline}. */
export interface AnswerHeadlineProps {
  /** The headline. */
  headline: string;
  /** Sub-lines, each a complete sentence. */
  lines?: string[];
}

/**
 * Render a headline and its lines.
 *
 * @param props - See {@link AnswerHeadlineProps}.
 */
const AnswerHeadline: React.FC<AnswerHeadlineProps> = ({ headline, lines = [] }) => {
  const words = headline.split(' ');
  return (
    <div className="space-y-1">
      <p key={headline} className="text-base font-semibold text-neutral-900">
        {words.map((word, i) => (
          <React.Fragment key={i}>
            <span className="word-rise inline-block" style={{ '--i': i } as React.CSSProperties}>
              {word}
            </span>{' '}
          </React.Fragment>
        ))}
      </p>
      {lines.map((line, i) => (
        <p
          key={line}
          className="word-rise text-sm text-neutral-700"
          style={{ '--i': words.length + i } as React.CSSProperties}
        >
          {line}
        </p>
      ))}
    </div>
  );
};

export default AnswerHeadline;
