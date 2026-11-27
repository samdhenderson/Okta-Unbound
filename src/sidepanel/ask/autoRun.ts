/**
 * @module sidepanel/ask/autoRun
 * @description Whether a complete Ask sentence answers itself, or waits for Run.
 *
 * A question the reader completes runs at once unless its quote could grow with
 * the org (ADR-0013). Two things in a {@link VerbCost} can:
 *
 * - **A walk sized by the org's population** — a group roster or a user search.
 *   Its length is Okta's data, and on a large org it is hundreds of pages.
 * - **More requests than {@link AUTO_RUN_MAX_REQUESTS}.** A roster whose member
 *   count is in memory is quoted as exact pages, so a large group arrives here
 *   as a number rather than a walk.
 *
 * Every other walk is one entity's list — a user's groups or apps, an app's
 * group assignments, the org's rules — and runs without asking. Either way the
 * spend is visible: a run that waits shows its quote beside Run, and every run
 * reads through the scheduler, so the activity bar shows it with Cancel.
 */
import type { VerbCost, WalkKind } from '../selection/verbs/types';

/** The most requests a question may spend without the reader pressing Run. */
export const AUTO_RUN_MAX_REQUESTS = 5;

/**
 * Whether each walk kind's length grows with the org's population. A record, not
 * a set, so a new walk kind does not compile until someone decides.
 */
const SIZED_BY_ORG: Readonly<Record<WalkKind, boolean>> = {
  membership: true,
  'user-search': true,
  // A name search can find any number of groups, each walked for its members.
  'group-name-search': true,
  'app-assignment': false,
  'group-rule': false,
  'user-membership': false,
  'app-group-assignment': false,
  // One group's apps: bounded by the app inventory, not the people in it.
  'group-app': false,
};

/**
 * Whether a question with this quote runs as soon as the reader completes it.
 *
 * @param cost - The verb's quote for the complete sentence.
 * @returns `false` when the quote names an org-sized walk or exceeds the request ceiling.
 */
export function runsItself(cost: VerbCost): boolean {
  if (cost.requests > AUTO_RUN_MAX_REQUESTS) return false;
  return !(cost.walks ?? []).some((walk) => walk.count > 0 && SIZED_BY_ORG[walk.kind]);
}
