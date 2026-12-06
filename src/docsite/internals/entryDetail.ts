/**
 * @module docsite/internals/entryDetail
 * @description Whether an Internals entry has more to show than its compact form.
 * @see docs/docs-site.md
 */
import type { Entry } from './types';

/** True when the entry has anything beyond its signature and first sentence. */
export const hasDetail = (e: Entry): boolean =>
  Boolean(
    (e.doc && e.doc !== e.summary) ||
    e.remarks ||
    e.deprecated ||
    e.type?.length ||
    e.params?.length ||
    e.returns ||
    e.throws?.length ||
    e.examples?.length ||
    e.members?.length ||
    e.see?.length,
  );

/** True when `anchor` names this entry or one of its members. */
export const landsOn = (e: Entry, anchor: string | null | undefined): boolean =>
  Boolean(anchor && (anchor === e.anchor || anchor.startsWith(`${e.anchor}-`)));
