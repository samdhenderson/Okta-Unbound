/**
 * @module guide/chapters/index
 * @description Maps each chapter id to its chapter component, loaded lazily.
 *
 * @remarks
 * - Each chapter is its own chunk, so opening one chapter does not download the others.
 * - The record is keyed by {@link ChapterId}, so a chapter with no component is a type
 *   error, not a blank page.
 * - A chapter change fetches the next chunk before it starts the page transition
 *   (`useHashRoute`). A chunk already in is handed to `lazy` synchronously (`resolveChapter`),
 *   so the swap renders at once instead of suspending into a spinner. `preloadChapters` fetches every
 *   chunk while the browser is idle after the first paint, so a click rarely waits at all.
 *
 * @see docs/guide.md
 */
import { lazy, type LazyExoticComponent, type ComponentType } from 'react';
import type { ChapterId } from '../chapters';

type ChapterModule = { default: ComponentType };
type ChapterComponent = LazyExoticComponent<ComponentType>;

/** Each chapter's chunk, as the import that fetches it. */
export const CHAPTER_LOADERS: Readonly<Record<ChapterId, () => Promise<ChapterModule>>> = {
  welcome: () => import('./welcome'),
  home: () => import('./home'),
  users: () => import('./users'),
  groups: () => import('./groups'),
  apps: () => import('./apps'),
  rules: () => import('./rules'),
  policies: () => import('./policies'),
  export: () => import('./export'),
  history: () => import('./history'),
  selection: () => import('./selection'),
  launchpad: () => import('./launchpad'),
  roadmap: () => import('./roadmap'),
};

const LOADED: Partial<Record<ChapterId, ChapterModule>> = {};

/** Fetch a chapter's chunk and keep it, so its component renders without suspending. */
export function loadChapter(id: ChapterId): Promise<ChapterModule> {
  return CHAPTER_LOADERS[id]().then((module) => {
    LOADED[id] = module;
    return module;
  });
}

/**
 * What `lazy` is handed. A chunk already in comes back as a thenable that
 * settles synchronously, which React reads on the spot: the chapter renders on
 * its first pass instead of suspending into the spinner.
 */
function resolveChapter(id: ChapterId): Promise<ChapterModule> {
  const module = LOADED[id];
  if (!module) return loadChapter(id);
  return {
    then: (onFulfilled) =>
      onFulfilled ? Promise.resolve(onFulfilled(module)) : Promise.resolve(module),
  } as PromiseLike<ChapterModule> as Promise<ChapterModule>;
}

/** Fetch every chapter's chunk, one at a time, while the browser is idle. */
export function preloadChapters(): void {
  const ids = Object.keys(CHAPTER_LOADERS) as ChapterId[];
  const idle = (next: () => void) =>
    typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(next)
      : window.setTimeout(next, 0);
  const step = (index: number) => {
    const id = ids[index];
    if (!id) return;
    if (LOADED[id]) {
      step(index + 1);
      return;
    }
    void loadChapter(id)
      .catch(() => undefined)
      .then(() => idle(() => step(index + 1)));
  };
  idle(() => step(0));
}

export const CHAPTER_COMPONENTS: Readonly<Record<ChapterId, ChapterComponent>> = {
  welcome: lazy(() => resolveChapter('welcome')),
  home: lazy(() => resolveChapter('home')),
  users: lazy(() => resolveChapter('users')),
  groups: lazy(() => resolveChapter('groups')),
  apps: lazy(() => resolveChapter('apps')),
  rules: lazy(() => resolveChapter('rules')),
  policies: lazy(() => resolveChapter('policies')),
  export: lazy(() => resolveChapter('export')),
  history: lazy(() => resolveChapter('history')),
  selection: lazy(() => resolveChapter('selection')),
  launchpad: lazy(() => resolveChapter('launchpad')),
  roadmap: lazy(() => resolveChapter('roadmap')),
};
