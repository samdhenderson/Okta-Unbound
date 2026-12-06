/**
 * @module guide/show/Headline
 * @description The large heading of a show: one sentence whose words arrive in sequence,
 * with a subline a beat behind.
 *
 * @remarks
 * - The words are split into spans so `guide.css` can cascade them on `--guide-i`.
 * - The heading carries the whole sentence as its accessible name, so a screen reader hears
 *   one line, not a list of words.
 *
 * @see docs/guide.md
 */
import React from 'react';

export interface HeadlineProps {
  /** The sentence. Seven words or fewer reads best. */
  text: string;
  /** One line under it. */
  subline?: string;
  /** Display size. `hero` is the overture's; `chapter` is every other show's. */
  size?: 'hero' | 'chapter';
  id?: string;
}

/*
 * Fluid, in `guide.css`: each size is bounded by the column it stands in (a
 * container query unit) and by the window's height, so a headline neither
 * crowds a narrow column into one word a line nor runs off a short screen.
 */
const SIZE: Record<NonNullable<HeadlineProps['size']>, string> = {
  hero: 'guide-headline-hero',
  chapter: 'guide-headline-chapter',
};

const Headline: React.FC<HeadlineProps> = ({ text, subline, size = 'chapter', id }) => {
  const words = text.split(' ');
  return (
    <div className="flex max-w-(--guide-prose-w) flex-col gap-5">
      <h2
        id={id}
        aria-label={text}
        className={`guide-headline ${SIZE[size]} font-semibold leading-none tracking-tight text-balance text-neutral-900`}
      >
        {words.map((word, index) => (
          <span
            key={index}
            aria-hidden="true"
            className="inline-block"
            style={{ '--guide-i': index } as React.CSSProperties}
          >
            {word}
            {index < words.length - 1 ? ' ' : null}
          </span>
        ))}
      </h2>
      {subline ? (
        <p
          className="guide-subline max-w-prose text-lg leading-relaxed text-pretty text-neutral-600"
          style={{ '--guide-i': words.length } as React.CSSProperties}
        >
          {subline}
        </p>
      ) : null}
    </div>
  );
};

export default Headline;
