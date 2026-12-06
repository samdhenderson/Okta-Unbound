/**
 * @module sidepanel/activity/digest/background
 * @description Background clients: the desktop agents and token refreshes that sign a person
 * in at an OAuth token endpoint without a browser. It is pure.
 *
 * @remarks
 * - A Kandji Passport check writes five events in one request every five minutes; read raw,
 *   they bury everything else. Here each request is one check and each client is one line.
 * - A check is shown on its own only when it differs from that client's usual checks: it
 *   failed, a policy answered other than ALLOW, or it came from another IP, place or device.
 * - "Usual" is the most common value among the checks read. It is a count of what was read,
 *   said as such, never a claim about what is normal for the person.
 *
 * @see docs/activity.md
 */
import type { SystemLogEvent } from '../../../shared/schemas/okta';
import {
  clientProduct,
  deviceOf,
  eventApp,
  isTokenEndpoint,
  placeOf,
  type AppLabel,
} from './eventFacts';

/** One background check: the events of one request. */
export interface BackgroundCheck {
  key: string;
  at: string;
  app: AppLabel | null;
  /** The client named by the user agent (`Iru Daemon`). */
  product: string | null;
  ip: string | null;
  place: string | null;
  device: string | null;
  failed: boolean;
  /** Okta's reason for a failure, verbatim. */
  reason: string | null;
  /** A policy result other than ALLOW, when one was logged. */
  policy: string | null;
  events: SystemLogEvent[];
}

/** Why a check is shown on its own. */
export type CheckDifference = 'failed' | 'policy' | 'ip' | 'place' | 'device';

/** A check shown on its own, and why. */
export interface CheckException {
  check: BackgroundCheck;
  why: CheckDifference[];
}

/** One background client, across the checks read. */
export interface BackgroundClient {
  key: string;
  /** The app's label, else the user-agent product, else `null` (unnamed). */
  label: string | null;
  app: AppLabel | null;
  product: string | null;
  /** Checks read. */
  checks: number;
  /** Checks read that failed. */
  failures: number;
  first: string;
  last: string;
  /** The most common value among the checks read. */
  usual: { ip: string | null; place: string | null; device: string | null };
  /** Checks that differ from `usual`, newest first. */
  exceptions: CheckException[];
  /** Every check read, newest first. */
  all: BackgroundCheck[];
}

/**
 * Split events into background (token endpoint) and interactive.
 *
 * @param events - Events, newest first.
 */
export function splitBackground(events: readonly SystemLogEvent[]): {
  background: SystemLogEvent[];
  interactive: SystemLogEvent[];
} {
  const background: SystemLogEvent[] = [];
  const interactive: SystemLogEvent[] = [];
  for (const event of events) (isTokenEndpoint(event) ? background : interactive).push(event);
  return { background, interactive };
}

/**
 * Group background events into checks, one per request.
 *
 * @param events - Background events, newest first.
 */
export function toBackgroundChecks(events: readonly SystemLogEvent[]): BackgroundCheck[] {
  const byRequest = new Map<string, SystemLogEvent[]>();
  for (const event of events) {
    const key = event.transaction?.id || event.uuid;
    const group = byRequest.get(key);
    if (group) group.push(event);
    else byRequest.set(key, [event]);
  }
  return [...byRequest.entries()].map(([key, group]) => {
    const anchor = group[0];
    const failure = group.find((event) => event.outcome?.result === 'FAILURE');
    const policy = group.find(
      (event) => event.eventType === 'policy.evaluate_sign_on' && event.outcome?.result !== 'ALLOW',
    );
    return {
      key,
      at: anchor.published,
      app: group.map(eventApp).find((app) => app !== null) ?? null,
      product: clientProduct(anchor),
      ip: anchor.client?.ipAddress ?? null,
      place: placeOf(anchor),
      device: deviceOf(anchor),
      failed: failure !== undefined,
      reason: failure?.outcome?.reason ?? null,
      policy: policy?.outcome?.result ?? null,
      events: group,
    };
  });
}

/** The most common non-null value; on a tie, the one seen most recently. */
function mostCommon(values: ReadonlyArray<string | null>): string | null {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best: string | null = null;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

/** How a check differs from its client's usual. */
function differences(check: BackgroundCheck, usual: BackgroundClient['usual']): CheckDifference[] {
  const why: CheckDifference[] = [];
  if (check.failed) why.push('failed');
  if (check.policy) why.push('policy');
  if (check.ip && usual.ip && check.ip !== usual.ip) why.push('ip');
  if (check.place && usual.place && check.place !== usual.place) why.push('place');
  if (check.device && usual.device && check.device !== usual.device) why.push('device');
  return why;
}

/**
 * Fold checks into one line per client.
 *
 * A check is keyed by the app it names. A check that names none (a refused
 * password writes only the failed factor event) joins the one client that
 * shares its user-agent product, when exactly one does; otherwise it is a client
 * of its own, named by its product.
 *
 * @param checks - Checks, newest first.
 * @returns Clients, most recently active first.
 */
export function toBackgroundClients(checks: readonly BackgroundCheck[]): BackgroundClient[] {
  const groups = new Map<string, BackgroundCheck[]>();
  const appKeysByProduct = new Map<string, Set<string>>();
  for (const check of checks) {
    if (!check.app || !check.product) continue;
    const keys = appKeysByProduct.get(check.product) ?? new Set<string>();
    keys.add(`app:${check.app.id ?? check.app.label}`);
    appKeysByProduct.set(check.product, keys);
  }
  for (const check of checks) {
    let key: string;
    if (check.app) key = `app:${check.app.id ?? check.app.label}`;
    else {
      const owners = check.product ? appKeysByProduct.get(check.product) : undefined;
      key = owners && owners.size === 1 ? [...owners][0] : `product:${check.product ?? 'unnamed'}`;
    }
    const group = groups.get(key);
    if (group) group.push(check);
    else groups.set(key, [check]);
  }
  return [...groups.entries()].map(([key, all]) => {
    const app = all.find((check) => check.app)?.app ?? null;
    const product = mostCommon(all.map((check) => check.product));
    const usual = {
      ip: mostCommon(all.map((check) => check.ip)),
      place: mostCommon(all.map((check) => check.place)),
      device: mostCommon(all.map((check) => check.device)),
    };
    const exceptions = all
      .map((check) => ({ check, why: differences(check, usual) }))
      .filter((exception) => exception.why.length > 0);
    return {
      key,
      label: app?.label ?? product,
      app,
      product,
      checks: all.length,
      failures: all.filter((check) => check.failed).length,
      first: all[all.length - 1].at,
      last: all[0].at,
      usual,
      exceptions,
      all,
    };
  });
}
