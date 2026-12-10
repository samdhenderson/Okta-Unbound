/**
 * @module sidepanel/activity/digest/appUse
 * @description Who has an app and who uses it: the people it is assigned to today, set against
 * the people the sign-ins read show opening it or being refused.
 *
 * @remarks
 * - "Not seen opening it" is stated against the stretch the sign-ins read covered, never as
 *   "never used". A person who opened it before that stretch, or through a path Okta does not
 *   log as an app sign-in, is not seen.
 *
 * @see docs/activity.md
 */
import type { SystemLogEvent } from '../../../shared/schemas/okta';
import { entityLabel } from './eventFacts';
import { outcomeClassOf } from '../outcome';

/** One person's sign-ins to the app, across the read. */
export interface PersonUse {
  /** The person; `name` is `null` when the event did not name them (never their id). */
  person: { id: string; name: string | null };
  opened: number;
  refused: number;
  /** Their newest open, epoch ms, or `null` when they were only refused. */
  lastOpened: number | null;
  /** Their newest refusal, with Okta's reason when it gave one. */
  lastRefused: { at: number; reason: string | null } | null;
}

/** One person the app is assigned to, as far as the panel needs. */
export interface Assignee {
  id: string;
  /** The app's username for them; `null` when Okta sent none (never their id). */
  name: string | null;
  /** How it is assigned: `USER` directly, `GROUP` through a group; `null` when Okta did not say. */
  scope: string | null;
}

/** The two lists set against each other. */
export interface HasVsUses {
  /** Assigned and seen opening it. */
  using: PersonUse[];
  /** Assigned, and not seen opening it in the sign-ins read. */
  notSeen: Assignee[];
  /** Seen opening it, and not assigned today. */
  openedNotAssigned: PersonUse[];
  /** Refused and never seen opening it, and not assigned today. */
  refusedNotAssigned: PersonUse[];
}

const refusedOutcome = (event: SystemLogEvent) =>
  outcomeClassOf(event.outcome?.result) === 'refused';

/**
 * Fold an app's sign-ins by person, most recently active first.
 *
 * @param events - `user.authentication.sso` events targeting the app.
 */
export function toAppUse(events: readonly SystemLogEvent[]): PersonUse[] {
  const byPerson = new Map<string, PersonUse>();
  for (const event of events) {
    const actor = event.actor;
    if (!actor?.id || actor.type !== 'User') continue;
    const at = Date.parse(event.published);
    const use = byPerson.get(actor.id) ?? {
      person: { id: actor.id, name: entityLabel(actor) },
      opened: 0,
      refused: 0,
      lastOpened: null,
      lastRefused: null,
    };
    if (refusedOutcome(event)) {
      use.refused += 1;
      if (!use.lastRefused || at > use.lastRefused.at) {
        use.lastRefused = { at, reason: event.outcome?.reason ?? null };
      }
    } else if (event.outcome?.result === 'SUCCESS') {
      use.opened += 1;
      if (use.lastOpened === null || at > use.lastOpened) use.lastOpened = at;
    }
    byPerson.set(actor.id, use);
  }
  const latest = (use: PersonUse) => Math.max(use.lastOpened ?? 0, use.lastRefused?.at ?? 0);
  return [...byPerson.values()].sort((a, b) => latest(b) - latest(a));
}

/**
 * Set who has the app against who used it.
 *
 * @param uses - {@link toAppUse}'s answer.
 * @param assignees - Everyone the app is assigned to today (a finished walk).
 */
export function hasVsUses(uses: readonly PersonUse[], assignees: readonly Assignee[]): HasVsUses {
  const assigned = new Set(assignees.map((assignee) => assignee.id));
  const opened = new Set(uses.filter((use) => use.opened > 0).map((use) => use.person.id));
  return {
    using: uses.filter((use) => use.opened > 0 && assigned.has(use.person.id)),
    notSeen: assignees.filter((assignee) => !opened.has(assignee.id)),
    openedNotAssigned: uses.filter((use) => use.opened > 0 && !assigned.has(use.person.id)),
    refusedNotAssigned: uses.filter(
      (use) => use.opened === 0 && use.refused > 0 && !assigned.has(use.person.id),
    ),
  };
}
