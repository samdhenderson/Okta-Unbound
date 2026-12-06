/**
 * @module guide/chapters/index
 * @description Maps each chapter id to its chapter component, loaded lazily.
 *
 * @remarks
 * - Each chapter is its own chunk, so opening one chapter does not download the others.
 * - The record is keyed by {@link ChapterId}, so a chapter with no component is a type
 *   error, not a blank page.
 *
 * @see docs/guide.md
 */
import { lazy, type LazyExoticComponent, type ComponentType } from 'react';
import type { ChapterId } from '../chapters';

type ChapterComponent = LazyExoticComponent<ComponentType>;

export const CHAPTER_COMPONENTS: Readonly<Record<ChapterId, ChapterComponent>> = {
  welcome: lazy(() => import('./welcome')),
  home: lazy(() => import('./home')),
  users: lazy(() => import('./users')),
  groups: lazy(() => import('./groups')),
  apps: lazy(() => import('./apps')),
  rules: lazy(() => import('./rules')),
  policies: lazy(() => import('./policies')),
  export: lazy(() => import('./export')),
  history: lazy(() => import('./history')),
  selection: lazy(() => import('./selection')),
  launchpad: lazy(() => import('./launchpad')),
  roadmap: lazy(() => import('./roadmap')),
};
