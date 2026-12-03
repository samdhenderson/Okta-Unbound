/**
 * @module guide/status
 * @description How settled each part of the product is, in one place.
 *
 * Every chapter carries a chip and the closing roadmap chapter lists whatever
 * is not yet settled. Both read this registry, so they cannot disagree. The
 * vocabulary mirrors the tab map in `docs/product.md`; when that table moves,
 * this file moves with it.
 *
 * A correctness decision never reads a label: the chip and the roadmap branch
 * on {@link ChapterStatus}, and {@link STATUS_LABEL} is copy that can be
 * rewritten freely.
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
    note: 'Apps has a list but not yet a detail page of its own.',
  },
  rules: {
    status: 'in-progress',
    note: 'Rules explain themselves and predict impact, but do not yet have a detail page of their own.',
  },
  policies: {
    status: 'unresolved',
    note: 'Policies are read-only cards today. Whether this tab deepens or folds into the others is undecided.',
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
