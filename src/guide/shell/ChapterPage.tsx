/**
 * @module guide/shell/ChapterPage
 * @description The frame every chapter renders inside: the show, the body, and the feedback and
 * continue footer.
 *
 * @remarks
 * - A chapter supplies its show (beats and a stage render function) and its body. Everything a
 *   reader sees above and below comes from the registries, so a chapter cannot mislabel itself.
 * - A chapter with no stage (the roadmap) passes `show={null}` and renders its own type-only
 *   opening.
 * - The body is marked `data-testid="guide-body"`, so a story can scope its queries to the
 *   reader scenes and never match the show's still of the same fixture
 *   (`chapterStory.readerCanvas`).
 * - The body is grouped into bands, one feature each. A component child (`Scene`, or a
 *   chapter's own wrapper around one) closes a band, and the plain markup before it is its
 *   lead-in and belongs to the same band. The page scrolls natively: a band is a group, never
 *   a screen.
 * - The footer is the next chapter's opening line, set large. It rises with the scroll
 *   (`guide.css`).
 *
 * @see docs/guide.md
 */
import React from 'react';
import Icon from '../../sidepanel/components/shared/Icon';
import { chapterById, type ChapterId, hashFor, nextChapter, previousChapter } from '../chapters';
import { chapterIssueUrl } from '../links';
import { standingOf } from '../status';
import Show, { type ShowProps } from '../show/Show';
import FeedbackLink from './FeedbackLink';
import { useRevealOnView } from './useRevealOnView';

/** What a chapter gives its show: everything but the id. */
export type ShowSpec = Omit<ShowProps, 'id' | 'children'> & {
  /** The stage's contents for a beat. */
  render: ShowProps['children'];
};

export interface ChapterPageProps {
  id: ChapterId;
  /** The opening show, or `null` for a chapter that opens with type alone. */
  show: ShowSpec | null;
  children: React.ReactNode;
}

const ChapterPage: React.FC<ChapterPageProps> = ({ id, show, children }) => {
  const def = chapterById(id);
  const standing = standingOf(id);
  const previous = previousChapter(id);
  const next = nextChapter(id);
  const footerRef = useRevealOnView();

  return (
    <article className="guide-article flex flex-col gap-20 lg:gap-28" data-chapter={id}>
      {show ? (
        <Show
          id={id}
          beats={show.beats}
          stageLabel={show.stageLabel}
          minHeight={show.minHeight}
          hero={show.hero}
          opening={show.opening}
        >
          {show.render}
        </Show>
      ) : null}

      <div className="guide-article-body flex flex-col gap-16 lg:gap-20" data-testid="guide-body">
        {bands(children)}
      </div>

      <footer ref={footerRef} className="guide-scene guide-footer flex flex-col gap-8">
        {standing ? (
          <p className="max-w-(--guide-prose-w) text-sm leading-relaxed text-neutral-700">
            {standing.note ? <>{standing.note} </> : null}
            <FeedbackLink href={chapterIssueUrl(def)}>Have an opinion? Open an issue</FeedbackLink>
          </p>
        ) : null}
        <nav className="guide-continue-wrap flex flex-col gap-6" aria-label="Chapter">
          {next ? (
            <a href={hashFor(next.id)} className={CONTINUE_LINK}>
              <span className="flex items-center gap-2 text-sm font-medium text-neutral-600">
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 items-center justify-center rounded-md bg-primary-light text-primary-text"
                >
                  <Icon type={next.icon} size="sm" />
                </span>
                Next, {next.title}
              </span>
              <span className="guide-continue-headline font-semibold tracking-tight text-balance text-neutral-900">
                {next.headline}
              </span>
              <span className="guide-continue-cta inline-flex items-center gap-1.5 text-base font-medium text-primary">
                Continue
                <Icon type="chevron-right" size="sm" className="guide-continue-chevron shrink-0" />
              </span>
            </a>
          ) : null}
          {previous ? (
            <a href={hashFor(previous.id)} className={BACK_LINK}>
              <Icon type="chevron-left" size="sm" className="shrink-0 text-neutral-500" />
              <span>
                <span className="block text-xs text-neutral-500">Previous</span>
                {previous.title}
              </span>
            </a>
          ) : null}
        </nav>
      </footer>
    </article>
  );
};

/**
 * Group the body into bands, one feature each. A component child is a feature
 * and closes the band it is in; plain markup before it is that feature's
 * lead-in. Anything after the last component is a band of its own.
 */
function bands(children: React.ReactNode): React.ReactNode[] {
  const grouped: React.ReactNode[][] = [];
  let run: React.ReactNode[] = [];
  React.Children.forEach(children, (child) => {
    run.push(child);
    if (React.isValidElement(child) && typeof child.type !== 'string') {
      grouped.push(run);
      run = [];
    }
  });
  if (run.length) grouped.push(run);
  return grouped.map((band, index) => (
    <div key={index} className="guide-band flex flex-col gap-5">
      {band}
    </div>
  ));
}

/**
 * The continue band: the next chapter's headline, large, on a card that lifts
 * under the pointer (`guide.css`). The previous link stays small.
 */
const CONTINUE_LINK =
  'guide-continue press-subtle flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white px-6 py-8 no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary sm:px-10 sm:py-12';

const BACK_LINK =
  'press-subtle inline-flex w-fit items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-100 active:bg-neutral-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

export default ChapterPage;
