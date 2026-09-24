/**
 * @module guide/shell/ChapterPage
 * @description The frame every chapter renders inside: the show, the body,
 * and the feedback and continue footer.
 *
 * A chapter component supplies its show (beats and a stage render function)
 * and its body. Everything a reader sees above and below comes from the
 * registries, so a chapter cannot mislabel itself. A chapter with no stage
 * (the roadmap) passes `show={null}` and renders its own type-only opening.
 *
 * The body is marked `data-testid="guide-body"` so a story can scope its
 * queries to the reader scenes and never match the show's still of the same
 * fixture (`chapterStory.readerCanvas`).
 *
 * The body is grouped into bands, and a band is what the page snaps to
 * (`guide.css`): one screen, one feature. The grouping rule is how a chapter
 * is already written. A feature is a component (`Scene`, or a chapter's own
 * wrapper around one) and starts a band; the plain markup before it is the
 * prose that introduces it and belongs to the same band, so a reader never
 * lands on a lone connective sentence with the feature it introduces off
 * screen. A chapter that is prose all the way down (the roadmap) is one band,
 * taller than the screen, scrolled through a line at a time.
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

      <footer
        ref={footerRef}
        className="guide-scene flex flex-col gap-8 border-t border-neutral-200 pt-8"
      >
        {standing ? (
          <p className="max-w-(--guide-prose-w) text-sm leading-relaxed text-neutral-700">
            {standing.note ? <>{standing.note} </> : null}
            <FeedbackLink href={chapterIssueUrl(def)}>Have an opinion? Open an issue</FeedbackLink>
          </p>
        ) : null}
        <nav className="flex flex-col gap-6" aria-label="Chapter">
          {next ? (
            <a href={hashFor(next.id)} className={CONTINUE_LINK}>
              <span className="text-sm text-neutral-600">Next, {next.title}</span>
              <span className="text-2xl font-semibold leading-tight tracking-tight text-balance text-neutral-900 sm:text-3xl">
                {next.headline}
              </span>
              <span className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary">
                Continue
                <Icon type="chevron-right" size="sm" className="shrink-0" />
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
 * Group the body into bands, one screen each. A component child is a feature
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
 * The continue band: the next chapter's headline, wide, with the subtle press
 * of a large target. The previous link stays small.
 */
const CONTINUE_LINK =
  'press-subtle flex flex-col gap-2 rounded-lg border border-neutral-200 bg-white px-6 py-6 no-underline transition-colors duration-(--dur-instant) hover:border-neutral-300 hover:bg-neutral-50 active:bg-neutral-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary sm:px-8 sm:py-8';

const BACK_LINK =
  'press-subtle inline-flex w-fit items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-100 active:bg-neutral-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

export default ChapterPage;
