/**
 * @module sidepanel/activity/activityReadState
 * @description What a pane's System Log walk has established, worked out from the pages it
 * read: what the first page taught about the org's filter, whether the category was asked of
 * Okta or picked out of what was read, which events the category keeps, and how far back the
 * read reaches. It is pure.
 *
 * @remarks
 * - The answers are typed for gates: nothing here reads a string meant for a human.
 * - The hook that walks (`useEntityActivity`) applies these. The pane and the pictures read
 *   the typed answers.
 *
 * @see docs/claims.md
 */
import type { SystemLogEvent } from '../../shared/schemas/okta';
import type { ActivityReadAttempt, ActivityWindow } from './activityReadPlan';
import { kindClause } from './activityReadPlan';
import { activityKindOf, type ActivityKind } from './activitySentences';
import { ORG_TOKEN_PATH, requestPath } from './digest/eventFacts';
import type { RequestUriSupport } from './systemLogCapabilities';

/**
 * Where a chosen category was applied:
 * - `okta`: Okta was asked for the kind alone, so every page read holds only it.
 * - `panel`: the kind was picked out of everything read: `no-clause` when the
 *   kind has no filter Okta accepts (`other`), `refused` when Okta refused the
 *   filter with the kind in it. Pages then cover less time; the read says so.
 */
export type CategoryRead =
  | { kind: ActivityKind; at: 'okta' }
  | { kind: ActivityKind; at: 'panel'; reason: 'no-clause' | 'refused' };

/** What a read's first page taught. */
export interface FirstPageLessons {
  /** What the org showed about the `requestUri` clause; `null` teaches nothing. */
  requestUri: RequestUriSupport | null;
  /** `background` when token-endpoint sign-ins were left out at the source. */
  leftOut: 'background' | null;
}

/**
 * What the first page's answer teaches. A refusal of the clause is learned only
 * from an answer to the read without it; a 200 is checked, not trusted: an org
 * authorization server's token event in it means the org ignored the clause,
 * other events with none mean it applied it, and an empty answer proves
 * neither. (A custom authorization server's token path is not filtered, so it
 * proves nothing either way.)
 *
 * @param answered - The rung that answered.
 * @param events - The first page's events.
 */
export function firstPageLessons(
  answered: ActivityReadAttempt,
  events: readonly SystemLogEvent[],
): FirstPageLessons {
  if (answered.step === 'without-request-uri') return { requestUri: 'rejected', leftOut: null };
  if (!answered.refined || !answered.usesRequestUri) return { requestUri: null, leftOut: null };
  const ignored = events.some((event) => requestPath(event) === ORG_TOKEN_PATH);
  if (ignored) return { requestUri: 'ignored', leftOut: null };
  return { requestUri: events.length > 0 ? 'accepted' : null, leftOut: 'background' };
}

/**
 * Where the chosen category was applied, from the rung that answered.
 *
 * @param category - The kind chosen, or `null` for every kind.
 * @param answered - The rung that answered the first page.
 */
export function categoryRead(
  category: ActivityKind | null,
  answered: ActivityReadAttempt,
): CategoryRead | null {
  if (category === null) return null;
  if (answered.category === category) return { kind: category, at: 'okta' };
  return {
    kind: category,
    at: 'panel',
    reason: kindClause(category) === null ? 'no-clause' : 'refused',
  };
}

/**
 * The events a category keeps, which is every event when none is chosen. Applied to
 * what Okta answered too: a kind's filter is a superset of what the panel
 * classifies as the kind, never narrower.
 *
 * @param events - Events read, newest first.
 * @param category - The kind chosen, or `null`.
 */
export function inCategory(
  events: readonly SystemLogEvent[],
  category: ActivityKind | null,
): readonly SystemLogEvent[] {
  if (category === null) return events;
  return events.filter((event) => activityKindOf(event.eventType) === category);
}

/**
 * The oldest moment from which every event in the window was read, ISO 8601:
 * the window's start once nothing older remains, else the oldest event read
 * (of any kind, since a category picked out of the read still read that far), else
 * the window's end when nothing was read.
 *
 * @param window - The window read.
 * @param events - Every event read, newest first, before any category.
 * @param next - The next page's cursor, `null` once the window is read.
 */
export function readFromOf(
  window: ActivityWindow,
  events: readonly SystemLogEvent[],
  next: string | null,
): string {
  if (next === null) return window.since;
  return events.length > 0 ? events[events.length - 1].published : window.until;
}
