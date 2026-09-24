/**
 * @module guide/chapters/chapterStory
 * @description The one story rig every chapter story uses.
 *
 * A chapter story renders the chapter inside the real shell at full width, with
 * the page CSS loaded, and pins the hash so the dock marks the right row.
 * Storybook's indexer needs the meta to be a literal, so this exports a
 * decorator and the shared parameters rather than a whole meta; a chapter story
 * spreads them into its own object.
 *
 * Two helpers keep plays honest now that every chapter opens with a show:
 * `readerCanvas` scopes queries to the reader body, so a play never matches
 * the show's still of the same fixture; `awaitShow` waits for the show to
 * finish, so a motion-on play (and the axe pass after it) looks at settled
 * pixels.
 */
import { useEffect } from 'react';
import type { Decorator } from '@storybook/react-vite';
import { waitFor, within } from 'storybook/test';
import GuideShell from '../shell/GuideShell';
import { type ChapterId, hashFor } from '../chapters';
import '../guide.css';

/** Wrap the story in the shell with the rail on `id`. */
export function withGuideShell(id: ChapterId): Decorator {
  const WithShell: Decorator = (Story) => {
    useEffect(() => {
      window.location.hash = hashFor(id);
    }, []);
    return (
      <GuideShell chapter={id}>
        <Story />
      </GuideShell>
    );
  };
  return WithShell;
}

/** Parameters every chapter story shares. */
export const CHAPTER_PARAMETERS = {
  layout: 'fullscreen',
} as const;

/** Queries scoped to the reader body, below the show. */
export function readerCanvas(canvasElement: HTMLElement): ReturnType<typeof within> {
  const body = canvasElement.querySelector<HTMLElement>('[data-testid="guide-body"]');
  if (!body) throw new Error('No reader body: is the chapter inside ChapterPage?');
  return within(body);
}

/**
 * Resolve once the chapter's show has played through (or was skipped).
 *
 * The show starts when its stage is half in view, and a frameless show puts
 * its pieces on a screen of their own below the title, so the stage is
 * brought into the canvas first. Without that a story would wait for a show
 * nobody is looking at.
 */
export async function awaitShow(canvasElement: HTMLElement): Promise<void> {
  canvasElement.querySelector('[data-show-state]')?.scrollIntoView({ block: 'center' });
  await waitFor(
    () => {
      const show = canvasElement.querySelector('[data-show-state]');
      if (show && show.getAttribute('data-show-state') !== 'done') {
        throw new Error('show still playing');
      }
    },
    { timeout: 15000 },
  );
}
