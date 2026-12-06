/**
 * @module guide/chapters
 * @description The guide's table of contents: every chapter, in reading order. Reach for it to
 * add, reorder or retitle a chapter.
 *
 * @remarks
 * - Single source of truth for the chapter id union, the order the contents rail shows, and
 *   each chapter's title and one-line question.
 * - The hash in the URL is a chapter id (`#/rules`). Adding a chapter means adding one entry
 *   here, one component under `chapters/`, and one line in `chapters/index.ts`.
 * - The spine is tab by tab, matching `sidepanel/tabs.ts`: one chapter per tab and no deeper. A
 *   tab with a second job worth explaining gets another scene, not a chapter under a chapter,
 *   because the contents are a flat list of places and an indented row reads as a place you can
 *   only reach from somewhere else.
 *
 * @see docs/guide.md
 */

import type { IconType } from '../sidepanel/components/shared/Icon';

/** Identifier for each chapter. Doubles as the URL hash. */
export type ChapterId =
  | 'welcome'
  | 'home'
  | 'users'
  | 'groups'
  | 'apps'
  | 'rules'
  | 'policies'
  | 'export'
  | 'history'
  | 'selection'
  | 'launchpad'
  | 'roadmap';

/** One chapter: its stable id, its title, and the question it answers. */
export interface ChapterDef {
  /** Stable id, also the URL hash. */
  id: ChapterId;
  /** Visible title, in the rail and at the top of the chapter. */
  title: string;
  /**
   * The question the chapter answers, in one sentence. Shown under the title
   * and read by the rail as the row's secondary text.
   */
  question: string;
  /**
   * The show's headline: one idea, display size, at the top of the chapter.
   * Seven words or fewer, so it fits one screen at 72px.
   */
  headline: string;
  /** One sentence under the headline, in the reader's voice. */
  subline: string;
  /**
   * The glyph the dock shows for the chapter. A chapter about a tab uses that
   * tab's own rail icon (`sidepanel/tabs.ts`), so the dock reads as the rail.
   */
  icon: IconType;
}

/** Every chapter, in reading order. */
export const CHAPTERS: ReadonlyArray<ChapterDef> = [
  {
    id: 'welcome',
    icon: 'book',
    title: 'Welcome',
    question: 'How to open the panel, and what it is for.',
    headline: 'Unbound for Okta.',
    subline:
      'A side panel that answers the questions the admin console makes you work for, without leaving the page.',
  },
  {
    id: 'home',
    icon: 'home',
    title: 'Home',
    question: 'What can the panel do in my org?',
    headline: 'Every task, by kind.',
    subline:
      'One field to jump anywhere, the panel’s tasks by kind with the Okta tab’s page to use them on, questions answered in a sentence, and what you pinned.',
  },
  {
    id: 'users',
    icon: 'user',
    title: 'Users',
    question: 'Why does this person have what they have?',
    headline: "A user's access, explained.",
    subline:
      'Every group a person is in, the reason for each, and what moves when you edit their profile.',
  },
  {
    id: 'groups',
    icon: 'users',
    title: 'Groups',
    question: 'Who is in this, and why?',
    headline: 'Every member has a reason.',
    subline:
      'Who is in a group, how they got there, how healthy the population is, and one move to fix it.',
  },
  {
    id: 'apps',
    icon: 'app',
    title: 'Apps',
    question: 'Who can reach this, and through what?',
    headline: 'Direct, or through a group.',
    subline: "An app's groups, a group's apps, and the source of every assignment a person holds.",
  },
  {
    id: 'rules',
    icon: 'bolt',
    title: 'Rules',
    question: 'What does this rule do, and what breaks if it changes?',
    headline: 'Read the rule the way Okta does.',
    subline:
      'Check any rule against any person, clause by clause, and measure what changes before you touch it.',
  },
  {
    id: 'policies',
    icon: 'shield',
    title: 'Policies',
    question: 'What does sign-in require, and for whom?',
    headline: 'Okta says no. We say why.',
    subline: 'What sign-in requires, for whom, and the plain reason when a policy will not open.',
  },
  {
    id: 'export',
    icon: 'download',
    title: 'Export',
    question: 'Give me the evidence.',
    headline: 'Scope it, shape it, ship it.',
    subline:
      'Pick the entity, narrow it with a filter, choose the columns, and download the evidence as CSV.',
  },
  {
    id: 'history',
    icon: 'clipboard',
    title: 'History',
    question: 'What did I change, and can I undo it?',
    headline: 'Every change, and the way back.',
    subline: 'What you changed, when, and an undo for anything that can still be put back.',
  },
  {
    id: 'selection',
    icon: 'clipboard-check',
    title: 'Selection',
    question: 'Gather people from anywhere, then act on all of them at once.',
    headline: 'Tick anywhere. Act once.',
    subline:
      'Gather people, groups, and rules from any tab into one basket, then run one verb on all of them.',
  },
  {
    id: 'launchpad',
    icon: 'search',
    title: 'Launchpad',
    question: 'Get anywhere in two keystrokes.',
    headline: 'One key. Anywhere.',
    subline:
      'Jump to a section, a group, a person, an app, a rule, or a policy from wherever you are.',
  },
  {
    id: 'roadmap',
    icon: 'sparkles',
    title: 'Where This Is Going',
    question: 'What is still moving, and where to weigh in.',
    headline: 'Still moving.',
    subline: 'What is unfinished, what is capped, and where to weigh in.',
  },
];

/** The default chapter: what an empty or unknown hash opens. */
export const DEFAULT_CHAPTER: ChapterId = 'welcome';

const BY_ID: ReadonlyMap<ChapterId, ChapterDef> = new Map(CHAPTERS.map((c) => [c.id, c]));

/** Whether a string is a chapter id. */
export function isChapterId(value: string): value is ChapterId {
  return BY_ID.has(value as ChapterId);
}

/** The chapter with this id. Callers pass a validated id, so this never misses. */
export function chapterById(id: ChapterId): ChapterDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown chapter ${id}`);
  return def;
}

/**
 * Turn a `location.hash` into a chapter id. Accepts `#/rules`, `#rules` and
 * `rules`; anything unknown or empty opens {@link DEFAULT_CHAPTER}.
 */
export function parseHash(hash: string): ChapterId {
  const id = hash.replace(/^#\/?/, '').trim();
  return isChapterId(id) ? id : DEFAULT_CHAPTER;
}

/** The hash for a chapter, e.g. `#/rules`. */
export function hashFor(id: ChapterId): string {
  return `#/${id}`;
}

/** The chapter before this one in reading order, or `null` at the start. */
export function previousChapter(id: ChapterId): ChapterDef | null {
  const index = CHAPTERS.findIndex((c) => c.id === id);
  return index > 0 ? CHAPTERS[index - 1] : null;
}

/** The chapter after this one in reading order, or `null` at the end. */
export function nextChapter(id: ChapterId): ChapterDef | null {
  const index = CHAPTERS.findIndex((c) => c.id === id);
  return index >= 0 && index < CHAPTERS.length - 1 ? CHAPTERS[index + 1] : null;
}
