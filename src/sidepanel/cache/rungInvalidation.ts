/**
 * @module sidepanel/cache/rungInvalidation
 * @description What a detail rung's refresh drops. The rung's hooks re-run the
 * loads; this module owns the drop, because `invalidate` takes a prefix and one
 * segment too few turns "re-read this group" into "re-walk the org" with nothing
 * visible at the call site.
 *
 * Every key comes from {@link module:sidepanel/cache/keys}' factories; no literal
 * is written here.
 */
import { invalidate } from './entityCache';
import { cacheKeys } from './keys';

/**
 * Drop every cache entry the group detail rung reads, and nothing else.
 *
 * - `groupMembers/{id}` — the roster; `registerDerived` cascades this to
 *   `memberSource/{id}`, so the breakdown cannot outlive the list it summarises.
 * - `mfaScan/{id}` — the enrollment scan, which left standing would describe
 *   members who may no longer be in the group.
 *
 * Not dropped: the org-wide rule inventory and the app inventory. Both are
 * org-scoped and cost a full walk, and neither is a fact about this group.
 */
export function invalidateGroupDetail(groupId: string): void {
  invalidate(cacheKeys.groupMembers(groupId));
  invalidate(cacheKeys.mfaScan(groupId));
}
