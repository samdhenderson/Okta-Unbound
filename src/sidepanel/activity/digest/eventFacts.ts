/**
 * @module sidepanel/activity/digest/eventFacts
 * @description The one place that reads meaning out of a System Log event's loosely typed
 * fields: an app's label, the request path, Okta's own behaviour verdicts and risk level,
 * ThreatInsight's flag, the attributes a profile change named, the factor a check used, and
 * where and on what the event happened.
 *
 * @remarks
 * - Pure and lenient. `debugContext.debugData` is not a stable Okta contract, so every reader
 *   returns `null` (or an empty list) for a field that is absent or malformed: "not proven",
 *   never a fact.
 * - Nothing here reads `displayMessage`.
 *
 * @see docs/activity.md
 */
import type { SystemLogEvent } from '../../../shared/schemas/okta';

/** One `actor` or `target` entry. */
type LogEntity = NonNullable<SystemLogEvent['actor']>;

/** Okta's placeholder for a field it could not fill. */
const OKTA_UNKNOWN = 'unknown';

/** A string that carries a value: not empty and not Okta's `unknown` placeholder. */
function present(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed && trimmed.toLowerCase() !== OKTA_UNKNOWN ? trimmed : null;
}

/**
 * The name to show for an event's actor or target.
 *
 * An `AppInstance`'s `alternateId` is the app's label at the time of the event
 * ("Kandji Passport"); its `displayName` is the catalog type ("OpenID Connect
 * Client"). Every other type is named by `displayName` (a person's name, a
 * group's name), with `alternateId` (a login) as the fallback.
 *
 * @param entity - One `actor` or `target` entry.
 * @returns The name, or `null` when the event names none.
 */
export function entityLabel(entity: LogEntity | null | undefined): string | null {
  if (!entity) return null;
  if (entity.type === 'AppInstance') {
    return present(entity.alternateId) ?? present(entity.displayName);
  }
  return present(entity.displayName) ?? present(entity.alternateId);
}

/** An app named by an event: its id (to link) and label. */
export interface AppLabel {
  id: string | null;
  label: string;
}

/**
 * The app an event names, from its first `AppInstance` target.
 *
 * @param event - The event.
 * @returns The app, or `null` when no target is an app with a name.
 */
export function eventApp(event: SystemLogEvent): AppLabel | null {
  const target = event.target?.find((candidate) => candidate.type === 'AppInstance');
  const label = entityLabel(target);
  return label ? { id: target?.id ?? null, label } : null;
}

/**
 * The request path Okta recorded for the event, without its query string.
 *
 * @param event - The event.
 */
export function requestPath(event: SystemLogEvent): string | null {
  const uri = present(event.debugContext?.debugData?.requestUri);
  return uri ? uri.split('?')[0] : null;
}

/** Okta's token endpoint, on the org or a custom authorization server. */
const TOKEN_ENDPOINT = /^\/oauth2\/(?:[A-Za-z0-9]+\/)?v1\/token$/;

/** The org authorization server's token endpoint: the path a filter can name exactly. */
export const ORG_TOKEN_PATH = '/oauth2/v1/token';

/**
 * Whether the event came through an OAuth token endpoint: a client exchanging
 * a password or refresh token without a browser (a desktop agent's background
 * check, a token refresh), not a person on a sign-in page.
 *
 * @param event - The event.
 */
export function isTokenEndpoint(event: SystemLogEvent): boolean {
  const path = requestPath(event);
  return path !== null && TOKEN_ENDPOINT.test(path);
}

/**
 * Read Okta's `{key=value, key=value}` text into a map.
 *
 * Keys start a segment only where `, Key=` appears, so a value that itself
 * holds commas ("reasons=Anomalous Device, Anomalous Location") stays whole.
 *
 * @param text - The field as Okta sent it.
 * @returns The pairs, or `null` when the text is not in that shape.
 */
export function parseBraceMap(text: string | null | undefined): Map<string, string> | null {
  if (!text) return null;
  const body = text.trim();
  if (!body.startsWith('{') || !body.endsWith('}')) return null;
  const inner = body.slice(1, -1);
  const keyAt = /(?:^|,\s*)([A-Za-z][A-Za-z0-9 _.-]*)=/g;
  const marks: Array<{ key: string; start: number; end: number }> = [];
  for (let match = keyAt.exec(inner); match; match = keyAt.exec(inner)) {
    marks.push({ key: match[1].trim(), start: match.index, end: keyAt.lastIndex });
  }
  if (marks.length === 0) return null;
  const pairs = new Map<string, string>();
  marks.forEach((mark, index) => {
    const valueEnd = index + 1 < marks.length ? marks[index + 1].start : inner.length;
    pairs.set(mark.key, inner.slice(mark.end, valueEnd).trim());
  });
  return pairs;
}

/** Okta's verdict on one sign-in behaviour: new, already seen, or not decidable. */
export type BehaviorVerdict = 'new' | 'known' | 'unknown';

/** The behaviours Okta judges on a sign-in, by the panel's name. */
export interface BehaviorVerdicts {
  device: BehaviorVerdict | null;
  place: BehaviorVerdict | null;
  ip: BehaviorVerdict | null;
  velocity: BehaviorVerdict | null;
}

/** Okta's key for each behaviour. */
const BEHAVIOR_KEYS: Record<keyof BehaviorVerdicts, string> = {
  device: 'New Device',
  place: 'New Geo-Location',
  ip: 'New IP',
  velocity: 'Velocity',
};

/** One Okta value as a verdict. UNKNOWN and BAD_REQUEST both mean Okta couldn't tell. */
function verdict(value: string | undefined): BehaviorVerdict | null {
  switch (value?.toUpperCase()) {
    case 'POSITIVE':
      return 'new';
    case 'NEGATIVE':
      return 'known';
    case 'UNKNOWN':
    case 'BAD_REQUEST':
      return 'unknown';
    default:
      return null;
  }
}

/**
 * Okta's behaviour-detection verdicts on the event, from `debugData.behaviors`.
 *
 * @param event - A sign-in or policy event.
 * @returns Each verdict, `null` where Okta did not report one; `null` overall
 * when the event carries no readable behaviours.
 */
export function behaviorVerdicts(event: SystemLogEvent): BehaviorVerdicts | null {
  const pairs = parseBraceMap(event.debugContext?.debugData?.behaviors);
  if (!pairs) return null;
  const out = {} as BehaviorVerdicts;
  for (const key of Object.keys(BEHAVIOR_KEYS) as Array<keyof BehaviorVerdicts>) {
    out[key] = verdict(pairs.get(BEHAVIOR_KEYS[key]));
  }
  return out;
}

/** Okta's risk level for a sign-in. */
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

/**
 * Okta's risk level, from `debugData.risk` (`{level=MEDIUM, reasons=…}`).
 *
 * @param event - The event.
 */
export function riskLevel(event: SystemLogEvent): RiskLevel | null {
  const level = parseBraceMap(event.debugContext?.debugData?.risk)?.get('level')?.toUpperCase();
  return level === 'LOW' || level === 'MEDIUM' || level === 'HIGH' ? level : null;
}

/**
 * Whether Okta ThreatInsight marked the request, from `debugData.threatSuspected`.
 *
 * @param event - The event.
 * @returns `true` or `false` as Okta reported it; `null` when it did not.
 */
export function threatSuspected(event: SystemLogEvent): boolean | null {
  const value = event.debugContext?.debugData?.threatSuspected?.trim().toLowerCase();
  return value === 'true' ? true : value === 'false' ? false : null;
}

/**
 * The attribute names a profile change listed, from `debugData.changedAttributes`.
 * Okta logs names only, never the old or new values.
 *
 * @param event - The event.
 */
export function changedAttributes(event: SystemLogEvent): string[] {
  const text = event.debugContext?.debugData?.changedAttributes;
  if (!text) return [];
  return [...new Set(text.split(',').map((name) => name.trim()))].filter(Boolean);
}

/**
 * What the person verified with: the authenticator a factor event names
 * ("Password", "Okta Verify"), else Okta's factor code.
 *
 * @param event - The event.
 */
export function verifiedWith(event: SystemLogEvent): string | null {
  const enrollment = event.target?.find((target) => target.type === 'AuthenticatorEnrollment');
  return entityLabel(enrollment) ?? present(event.debugContext?.debugData?.factor);
}

/**
 * Where the client was: city and country as Okta geolocated the IP.
 *
 * @param event - The event.
 * @returns `Denver, United States`, or `null` when Okta placed it nowhere.
 */
export function placeOf(event: SystemLogEvent): string | null {
  const geo = event.client?.geographicalContext;
  const parts = [present(geo?.city), present(geo?.country)].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

/**
 * What the client was: operating system and browser as Okta parsed the user
 * agent. A browser Okta could not name is left out rather than shown as UNKNOWN.
 *
 * @param event - The event.
 * @returns `Mac OS X · Chrome`, or `null` when Okta named neither.
 */
export function deviceOf(event: SystemLogEvent): string | null {
  const agent = event.client?.userAgent;
  const browser = present(agent?.browser);
  const parts = [present(agent?.os), browser && browserName(browser)].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Okta's browser codes whose product name is not the code in title case. */
const BROWSER_NAMES: Readonly<Record<string, string>> = {
  CHROMIUM_EDGE: 'Edge',
  IE: 'Internet Explorer',
};

/**
 * A browser code as its product name: `CHROME` → `Chrome`, `CHROMIUM_EDGE` → `Edge`.
 *
 * @param code - Okta's `client.userAgent.browser`.
 */
export function browserName(code: string): string {
  return (
    BROWSER_NAMES[code] ??
    code
      .toLowerCase()
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
  );
}

/**
 * The product token that leads the raw user agent (`Iru Daemon`, `Mozilla`), for
 * naming a background client the event does not tie to an app.
 *
 * @param event - The event.
 */
export function clientProduct(event: SystemLogEvent): string | null {
  const raw = present(event.client?.userAgent?.rawUserAgent);
  if (!raw) return null;
  const first = raw.split('/')[0];
  try {
    return present(decodeURIComponent(first));
  } catch {
    return present(first);
  }
}

/** The ids that tie an event to others: its sign-in session and its request. */
export interface JoinKeys {
  rootSession: string | null;
  session: string | null;
  transaction: string | null;
}

/**
 * The event's join keys.
 *
 * @param event - The event.
 */
export function joinKeys(event: SystemLogEvent): JoinKeys {
  return {
    rootSession: present(event.authenticationContext?.rootSessionId),
    session: present(event.authenticationContext?.externalSessionId),
    transaction: present(event.transaction?.id),
  };
}
