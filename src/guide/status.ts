/**
 * @module guide/status
 * @description How settled each part of the product is, in one place.
 *
 * @remarks
 * - Every chapter's chip and the roadmap chapter's list of unsettled work both read this
 *   registry, so they cannot disagree.
 * - The vocabulary mirrors the tab map in `docs/product.md`; when that table moves, this file
 *   moves with it.
 * - The chip and the roadmap branch on {@link ChapterStatus}. {@link STATUS_LABEL} is copy
 *   and can be rewritten freely.
 *
 * @see docs/guide.md
 */
import type { ChapterId } from './chapters';

/** How settled a chapter's subject is. */
export type ChapterStatus =
  /** Done and expected to stay as it is. */
  | 'shipped'
  /** Done, and deliberately not growing. */
  | 'capped'
  /** Usable today, actively changing. */
  | 'in-progress'
  /** Its shape is an open question. */
  | 'unresolved';

/** Reader-facing label per status. Copy only. */
export const STATUS_LABEL: Readonly<Record<ChapterStatus, string>> = {
  shipped: 'Shipped',
  capped: 'Capped',
  'in-progress': 'In progress',
  unresolved: 'Unresolved',
};

/** One chapter's standing, with the sentence the roadmap shows for it. */
export interface ChapterStanding {
  status: ChapterStatus;
  /**
   * Why it is not simply shipped, in one sentence, for the roadmap chapter.
   * Required for anything other than `shipped`; omitted for shipped work.
   */
  note?: string;
}

/**
 * Standing per chapter. The two bookend chapters (`welcome`, `roadmap`) are
 * about the guide itself, not a feature, and carry no chip; they are absent
 * here on purpose and the type says so.
 */
export type FeatureChapterId = Exclude<ChapterId, 'welcome' | 'roadmap'>;

export const CHAPTER_STANDING: Readonly<Record<FeatureChapterId, ChapterStanding>> = {
  home: {
    status: 'in-progress',
    note: 'Home was rebuilt around its tasks by kind, and the list is still growing: a task joins it once the panel can open the page that answers it in one press.',
  },
  users: { status: 'shipped' },
  groups: { status: 'shipped' },
  apps: {
    status: 'in-progress',
    note: 'An app has a page of its own for reading who can reach it and through what. That page cannot yet change an assignment or export what it shows.',
  },
  rules: { status: 'shipped' },
  policies: {
    status: 'unresolved',
    note: 'A policy opens onto a page that reads its rules in evaluation order. What a rule then demands (device, factors, session length) is not shown, and whether this tab deepens or folds into the others is undecided.',
  },
  export: {
    status: 'capped',
    note: 'Export does what it does and is not growing. New columns, yes; new kinds of export, by request.',
  },
  history: {
    status: 'in-progress',
    note: 'History records and undoes the writes this panel makes. It is being widened to cover more of them.',
  },
  selection: { status: 'shipped' },
  launchpad: { status: 'shipped' },
};

/** The standing of one feature chapter, or `null` for a bookend chapter. */
export function standingOf(id: ChapterId): ChapterStanding | null {
  if (id === 'welcome' || id === 'roadmap') return null;
  return CHAPTER_STANDING[id];
}
