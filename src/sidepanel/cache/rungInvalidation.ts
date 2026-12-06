/**
 * @module sidepanel/cache/rungInvalidation
 * @description What a detail rung's refresh drops. The rung's hooks re-run the loads;
 * this module owns the drop.
 *
 * @remarks
 * - `invalidate` takes a prefix. One segment too few turns "re-read this group" into
 *   "re-walk the org", with nothing visible at the call site.
 * - Every key comes from the factories in `sidepanel/cache/keys`. No literal is written
 *   here.
 *
 * @see docs/state-management.md
 */
import { invalidate } from './entityCache';
import { cacheKeys } from './keys';

/**
 * Drop every cache entry the group detail rung reads, and nothing else.
 *
 * - `groupMembers/{id}`: the roster. `registerDerived` cascades this to
 *   `memberSource/{id}`, so the breakdown cannot outlive the list it summarises.
 * - `mfaScan/{id}`: the enrollment scan, which left standing would describe
 *   members who may no longer be in the group.
 *
 * Not dropped: the org-wide rule inventory and the app inventory. Both are
 * org-scoped and cost a full walk, and neither is a fact about this group.
 */
export function invalidateGroupDetail(groupId: string): void {
  invalidate(cacheKeys.groupMembers(groupId));
  invalidate(cacheKeys.mfaScan(groupId));
}

/**
 * Drop every cache entry the app detail rung reads, and nothing else.
 *
 * - `appGroupAssignments/{id}`: the live group-assignment walk, read when the
 *   snapshot did not cover this app.
 * - `appSigningKeys/{id}`: the key credentials behind the certificate fact.
 * - `appAssignmentScopes/{id}`: the *Count people* totals, which a refresh must
 *   not keep stating once assignments may have moved.
 *
 * Not dropped: the org snapshot, which the background owns and re-syncs on its
 * own schedule, and the app's System Log page, which is component state.
 */
export function invalidateAppDetail(appId: string): void {
  invalidate(cacheKeys.appGroupAssignments(appId));
  invalidate(cacheKeys.appSigningKeys(appId));
  invalidate(cacheKeys.appAssignmentScopes(appId));
}
