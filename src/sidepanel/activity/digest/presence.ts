/**
 * @module sidepanel/activity/digest/presence
 * @description Where a background client was, and when it went quiet: its checks folded into
 * stretches of steady check-ins from one place. And the one alert the two halves of the log
 * can prove together: an interactive sign-in that Okta placed somewhere other than where a
 * managed device was checking in from, minutes apart.
 *
 * @remarks
 * - Pure.
 * - Both halves of the alert are logged facts (Okta's geolocation of two IP addresses), and
 *   the alert says exactly that. It never claims who was where, or why.
 *
 * @see docs/activity.md
 */
import type { BackgroundCheck, BackgroundClient } from './background';
import type { SignInFact } from './signIns';
import type { TimeRange } from '../instrument';

/**
 * The longest silence inside one stretch. Agents like Kandji Passport check in
 * every five minutes; a gap longer than this is stated as "no checks between".
 */
export const PRESENCE_GAP_MS = 20 * 60_000;

/** How close in time a sign-in and a check must be for "two places". */
export const TWO_PLACES_MS = 10 * 60_000;

/** Steady check-ins from one place. */
export interface PresenceStretch {
  from: number;
  to: number;
  place: string | null;
  ip: string | null;
  /** Checks in the stretch. */
  checks: number;
  /** The stretch is somewhere other than the client's usual place. */
  elsewhere: boolean;
}

/**
 * A client's working checks as stretches, oldest first. A failed check is not a
 * check-in from anywhere and is left to the client's exceptions.
 *
 * @param client - A background client.
 */
export function toPresence(client: BackgroundClient): PresenceStretch[] {
  const checks = client.all
    .filter((check) => !check.failed)
    .map((check) => ({ check, at: Date.parse(check.at) }))
    .filter(({ at }) => Number.isFinite(at))
    .sort((a, b) => a.at - b.at);
  const stretches: PresenceStretch[] = [];
  for (const { check, at } of checks) {
    const last = stretches[stretches.length - 1];
    if (
      last &&
      at - last.to <= PRESENCE_GAP_MS &&
      last.place === check.place &&
      last.ip === check.ip
    ) {
      last.to = at;
      last.checks += 1;
    } else {
      stretches.push({
        from: at,
        to: at,
        place: check.place,
        ip: check.ip,
        checks: 1,
        elsewhere:
          check.place !== null && client.usual.place !== null && check.place !== client.usual.place,
      });
    }
  }
  return stretches;
}

/**
 * Where a client was at a moment: in a stretch; quiet inside a range whose
 * checks were read (between the stretches either side that the range reaches);
 * or not read at all.
 */
export type PresenceAt =
  | { kind: 'checking-in'; stretch: PresenceStretch }
  | {
      kind: 'quiet';
      /** The range read around the moment: quiet is stated only inside it. */
      range: TimeRange;
      after: PresenceStretch | null;
      before: PresenceStretch | null;
    }
  | { kind: 'not-read' };

/**
 * Where a client was at a moment.
 *
 * @param stretches - Oldest first.
 * @param at - The moment, epoch ms.
 * @param covered - Where the client's checks were read.
 */
export function presenceAt(
  stretches: readonly PresenceStretch[],
  at: number,
  covered: readonly TimeRange[],
): PresenceAt {
  const stretch = stretches.find((s) => s.from <= at && at <= s.to);
  if (stretch) return { kind: 'checking-in', stretch };
  const range = mergeRanges(covered).find((r) => r.from <= at && at <= r.to);
  if (!range) return { kind: 'not-read' };
  const after = [...stretches].reverse().find((s) => s.to < at && s.to >= range.from) ?? null;
  const before = stretches.find((s) => s.from > at && s.from <= range.to) ?? null;
  return { kind: 'quiet', range, after, before };
}

/**
 * Ranges merged where they touch or overlap, oldest first: two days read back
 * to back are one stretch of reading.
 *
 * @param ranges - Ranges in any order.
 */
export function mergeRanges(ranges: readonly TimeRange[]): TimeRange[] {
  const merged: TimeRange[] = [];
  for (const range of [...ranges].sort((x, y) => x.from - y.from)) {
    const last = merged[merged.length - 1];
    if (last && range.from <= last.to + 1) last.to = Math.max(last.to, range.to);
    else merged.push({ ...range });
  }
  return merged;
}

/** A sign-in placed somewhere other than a managed device, minutes apart. */
export interface TwoPlaces {
  signIn: SignInFact;
  client: BackgroundClient;
  check: BackgroundCheck;
  /** Minutes between the two, rounded. */
  minutes: number;
}

/**
 * Every sign-in Okta placed somewhere other than a working background check
 * within {@link TWO_PLACES_MS}, newest first; the nearest such check is kept.
 *
 * @param signIns - Interactive sign-ins.
 * @param clients - Background clients.
 */
export function twoPlaces(
  signIns: readonly SignInFact[],
  clients: readonly BackgroundClient[],
): TwoPlaces[] {
  const found: TwoPlaces[] = [];
  for (const signIn of signIns) {
    if (!signIn.place) continue;
    const at = Date.parse(signIn.started ?? signIn.at);
    let best: TwoPlaces | null = null;
    let bestApart = Infinity;
    for (const client of clients) {
      for (const check of client.all) {
        if (check.failed || !check.place || check.place === signIn.place) continue;
        const apart = Math.abs(Date.parse(check.at) - at);
        if (apart > TWO_PLACES_MS || apart >= bestApart) continue;
        bestApart = apart;
        best = { signIn, client, check, minutes: Math.round(apart / 60_000) };
      }
    }
    if (best) found.push(best);
  }
  return found.sort((a, b) => b.signIn.at.localeCompare(a.signIn.at));
}
