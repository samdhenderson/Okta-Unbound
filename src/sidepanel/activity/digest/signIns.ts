/**
 * @module sidepanel/activity/digest/signIns
 * @description A person's interactive sign-ins as facts: when, whether it worked and Okta's
 * reason if not, what they verified with, where and on what, Okta's own verdicts (new device,
 * new place), and the apps opened or refused in that sign-in. Then the same facts turned
 * around, one line per app.
 *
 * @remarks
 * - Pure.
 * - Events are joined by session or request (`sessionJoin`). Background checks are separated
 *   before this runs (`background`).
 * - Every field is read from the events. Anything they do not carry stays `null`, never
 *   guessed.
 *
 * @see docs/activity.md
 */
import type { SystemLogEvent } from '../../../shared/schemas/okta';
import { orderAttention, type Attention } from './attention';
import {
  behaviorVerdicts,
  deviceOf,
  eventApp,
  placeOf,
  riskLevel,
  threatSuspected,
  verifiedWith,
  type AppLabel,
  type BehaviorVerdicts,
  type RiskLevel,
} from './eventFacts';
import { joinSessions } from './sessionJoin';
import { outcomeClassOf } from '../outcome';

/** How a sign-in ended. `continued`: apps opened in a sign-in older than what was read. */
export type SignInResult = 'succeeded' | 'failed' | 'denied' | 'locked' | 'continued';

/** An app opened in a sign-in. */
export interface AppOpen {
  app: AppLabel;
  /** Opens read in this sign-in. */
  opens: number;
  /** The latest open (ISO). */
  last: string;
}

/** An app refused in a sign-in. */
export interface AppDenial {
  /** The app, when the event named one. */
  app: AppLabel | null;
  /** A sign-on policy refused it, or the person is not assigned to it. */
  how: 'policy' | 'unassigned';
  at: string;
}

/** One sign-in, as a fact. */
export interface SignInFact {
  key: string;
  /** The newest event's time. */
  at: string;
  /** When the session started, when its start was read. */
  started: string | null;
  result: SignInResult;
  /** Okta's `outcome.reason` code for a failure, verbatim. */
  reason: string | null;
  apps: AppOpen[];
  denials: AppDenial[];
  /** Authenticators used, in the order first seen. */
  verifiedWith: string[];
  pushRejected: boolean;
  place: string | null;
  ip: string | null;
  device: string | null;
  verdicts: BehaviorVerdicts | null;
  risk: RiskLevel | null;
  threat: boolean | null;
  attention: Attention[];
  /** The events, newest first. Memory only. */
  events: SystemLogEvent[];
}

const isFailure = (event: SystemLogEvent) => outcomeClassOf(event.outcome?.result) === 'refused';

/** The event whose client and verdicts describe the sign-in: its start, else its newest. */
function anchorOf(events: readonly SystemLogEvent[]): SystemLogEvent {
  return events.find((event) => event.eventType === 'user.session.start') ?? events[0];
}

/** Fold one group's app sign-ins into opens, newest app first. */
function appOpens(events: readonly SystemLogEvent[]): AppOpen[] {
  const byApp = new Map<string, AppOpen>();
  for (const event of events) {
    if (event.eventType !== 'user.authentication.sso') continue;
    const app = eventApp(event);
    if (!app) continue;
    const key = app.id ?? app.label;
    const open = byApp.get(key);
    if (open) open.opens += 1;
    else byApp.set(key, { app, opens: 1, last: event.published });
  }
  return [...byApp.values()];
}

/** The refusals in one group. */
function denialsOf(events: readonly SystemLogEvent[]): AppDenial[] {
  const out: AppDenial[] = [];
  for (const event of events) {
    const policy =
      (event.eventType === 'policy.evaluate_sign_on' && event.outcome?.result === 'DENY') ||
      event.eventType === 'application.policy.sign_on.deny_access';
    const unassigned = event.eventType === 'app.generic.unauth_app_access_attempt';
    if (policy || unassigned) {
      out.push({
        app: eventApp(event),
        how: policy ? 'policy' : 'unassigned',
        at: event.published,
      });
    }
  }
  return out;
}

/**
 * State one joined group as a sign-in.
 *
 * @param events - One group, newest first.
 */
export function toSignInFact(events: SystemLogEvent[]): SignInFact {
  const start = events.find((event) => event.eventType === 'user.session.start');
  const locked = events.some((event) => event.eventType === 'user.account.lock');
  const pushRejected = events.some((event) => event.eventType === 'user.mfa.okta_verify.deny_push');
  const factorFailure = events.find(
    (event) => event.eventType.startsWith('user.authentication.') && isFailure(event),
  );
  const apps = appOpens(events);
  const denials = denialsOf(events);
  const startFailed = start !== undefined && isFailure(start);
  const startOk = start !== undefined && !startFailed;

  let result: SignInResult;
  if (locked) result = 'locked';
  else if (startFailed || (!startOk && (factorFailure || pushRejected))) result = 'failed';
  else if (!startOk && apps.length === 0 && denials.length > 0) result = 'denied';
  else if (startOk) result = 'succeeded';
  else result = 'continued';

  const failedEvent = startFailed ? start : (factorFailure ?? null);
  const anchor = anchorOf(events);
  const verdicts = behaviorVerdicts(anchor);
  const risk = riskLevel(anchor);
  const threat = threatSuspected(anchor);
  // Oldest first, successes only: what the person actually got through with.
  const methods = [
    ...new Set(
      [...events]
        .reverse()
        .filter((event) => event.outcome?.result === 'SUCCESS')
        .map(verifiedWith)
        .filter((name): name is string => name !== null),
    ),
  ];

  const attention: Attention[] = [];
  if (threat) attention.push('threat');
  if (locked) attention.push('locked');
  if (denials.length > 0) attention.push('denied');
  if (result === 'failed') attention.push('failed');
  if (pushRejected) attention.push('push-rejected');
  if (risk === 'HIGH') attention.push('risk-high');
  if (verdicts?.device === 'new') attention.push('new-device');
  if (verdicts?.place === 'new') attention.push('new-place');
  if (verdicts?.ip === 'new') attention.push('new-ip');

  return {
    key: events[events.length - 1].uuid,
    at: events[0].published,
    started: start?.published ?? null,
    result,
    reason: failedEvent?.outcome?.reason ?? null,
    apps,
    denials,
    verifiedWith: methods,
    pushRejected,
    place: placeOf(anchor),
    ip: anchor.client?.ipAddress ?? null,
    device: deviceOf(anchor),
    verdicts,
    risk,
    threat,
    attention: orderAttention(attention),
    events,
  };
}

/**
 * A person's interactive sign-ins, newest first.
 *
 * @param events - Interactive events (background checks already separated), newest first.
 */
export function toSignIns(events: readonly SystemLogEvent[]): SignInFact[] {
  return joinSessions(events).map(toSignInFact);
}

/** One app, across the sign-ins read. */
export interface AppAccess {
  app: AppLabel;
  /** The latest open read, or `null` when it was only refused. */
  lastOpened: string | null;
  /** Opens read. */
  opens: number;
  /** Sign-ins read in which it was opened. */
  signIns: number;
  /** The latest refusal read. */
  lastDenied: AppDenial | null;
}

/**
 * The sign-ins turned around: one line per app, most recently active first.
 * A refusal whose event named no app is not listed here; it stays on its sign-in.
 *
 * @param signIns - Sign-ins, newest first.
 */
export function toAppAccess(signIns: readonly SignInFact[]): AppAccess[] {
  const byApp = new Map<string, AppAccess>();
  const entry = (app: AppLabel) => {
    const key = app.id ?? app.label;
    let found = byApp.get(key);
    if (!found) {
      found = { app, lastOpened: null, opens: 0, signIns: 0, lastDenied: null };
      byApp.set(key, found);
    }
    return found;
  };
  for (const signIn of signIns) {
    for (const open of signIn.apps) {
      const found = entry(open.app);
      found.opens += open.opens;
      found.signIns += 1;
      if (!found.lastOpened || open.last > found.lastOpened) found.lastOpened = open.last;
    }
    for (const denial of signIn.denials) {
      if (!denial.app) continue;
      const found = entry(denial.app);
      if (!found.lastDenied || denial.at > found.lastDenied.at) found.lastDenied = denial;
    }
  }
  const latest = (access: AppAccess) =>
    [access.lastOpened, access.lastDenied?.at].filter(Boolean).sort().pop() ?? '';
  return [...byApp.values()].sort((a, b) => latest(b).localeCompare(latest(a)));
}
