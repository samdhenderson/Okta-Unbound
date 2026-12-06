/**
 * @module guide/chapters/index
 * @description Maps each chapter id to its chapter component, loaded lazily.
 *
 * @remarks
 * - Each chapter is its own chunk, so opening one chapter does not download the others.
 * - The record is keyed by {@link ChapterId}, so a chapter with no component is a type
 *   error, not a blank page.
 * - The loaders are exported beside the components so a chapter change can fetch the next
 *   chunk before it starts the page transition (`useHashRoute`). A transition that snapshots
 *   a loading spinner animates into the spinner.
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

export const CHAPTER_COMPONENTS: Readonly<Record<ChapterId, ChapterComponent>> = {
  welcome: lazy(CHAPTER_LOADERS.welcome),
  home: lazy(CHAPTER_LOADERS.home),
  users: lazy(CHAPTER_LOADERS.users),
  groups: lazy(CHAPTER_LOADERS.groups),
  apps: lazy(CHAPTER_LOADERS.apps),
  rules: lazy(CHAPTER_LOADERS.rules),
  policies: lazy(CHAPTER_LOADERS.policies),
  export: lazy(CHAPTER_LOADERS.export),
  history: lazy(CHAPTER_LOADERS.history),
  selection: lazy(CHAPTER_LOADERS.selection),
  launchpad: lazy(CHAPTER_LOADERS.launchpad),
  roadmap: lazy(CHAPTER_LOADERS.roadmap),
};
