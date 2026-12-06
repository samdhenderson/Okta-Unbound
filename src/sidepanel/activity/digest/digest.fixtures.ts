/**
 * @module sidepanel/activity/digest/digest.fixtures
 * @description Fake System Log events for the digest tests and stories, shaped like real ones.
 *
 * @remarks
 * - A desktop agent's background check is the five events Okta writes for one password grant
 *   at the token endpoint (factor, policy, app sign-in, two token grants), all in one request.
 * - Every id, name, address and place is a placeholder: `FAKE` ids, `example.com` logins, and
 *   IPs from the documentation ranges (192.0.2.x, 198.51.100.x, 203.0.113.x).
 *
 * @see docs/activity.md
 */
import { systemLogEventSchema, type SystemLogEvent } from '../../../shared/schemas/okta';

/** The person the fixtures are about. */
export const ALEX = {
  id: '00uFAKEalex',
  type: 'User',
  displayName: 'Alex Rivera',
  alternateId: 'alex.rivera@example.com',
};

/** An admin who acts on others. */
export const JORDAN = {
  id: '00uFAKEjordan',
  type: 'User',
  displayName: 'Jordan Lee',
  alternateId: 'jordan.lee@example.com',
};

/** A desktop agent's OIDC app: label in `alternateId`, catalog type in `displayName`. */
export const PASSPORT_APP = {
  id: '0oaFAKEpassport',
  type: 'AppInstance',
  alternateId: 'Kandji Passport',
  displayName: 'OpenID Connect Client',
};

/** A browser SAML app. */
export const SLACK_APP = {
  id: '0oaFAKEslack',
  type: 'AppInstance',
  alternateId: 'Slack',
  displayName: 'Slack',
};

/** A client's where and what. */
export interface FakeClient {
  ip: string;
  city: string;
  country: string;
  os: string;
  browser: string;
  rawUserAgent: string;
}

/** The managed Mac, checking in from the office. */
export const MAC_AGENT: FakeClient = {
  ip: '203.0.113.24',
  city: 'Denver',
  country: 'United States',
  os: 'Mac OS X',
  browser: 'UNKNOWN',
  rawUserAgent: 'Iru%20Daemon/5405 CFNetwork/3896.200.61 Darwin/27.2.0',
};

/** The same person in a browser on the same Mac. */
export const MAC_CHROME: FakeClient = {
  ip: '203.0.113.24',
  city: 'Denver',
  country: 'United States',
  os: 'Mac OS X',
  browser: 'CHROME',
  rawUserAgent: 'Mozilla/5.0 (Macintosh) Chrome/140.0',
};

/** A Windows browser in another country. */
export const LISBON_EDGE: FakeClient = {
  ip: '192.0.2.77',
  city: 'Lisbon',
  country: 'Portugal',
  os: 'Windows 11',
  browser: 'EDGE',
  rawUserAgent: 'Mozilla/5.0 (Windows NT 10.0) Edg/140.0',
};

let serial = 0;

/** A validated event from a partial shape, with a unique uuid. */
export function fakeEvent(raw: Record<string, unknown>): SystemLogEvent {
  serial += 1;
  return systemLogEventSchema.parse({ uuid: `uuid-FAKE-${serial}`, ...raw });
}

/** The `client` block for a fake client. */
function clientOf(client: FakeClient) {
  return {
    ipAddress: client.ip,
    device: 'Computer',
    userAgent: { rawUserAgent: client.rawUserAgent, os: client.os, browser: client.browser },
    geographicalContext: { city: client.city, country: client.country },
  };
}

/** Options for one background check. */
export interface CheckOptions {
  client?: FakeClient;
  /** The password was refused: only the failed factor event is written. */
  failed?: boolean;
  /** The policy answered something other than ALLOW. */
  policy?: 'ALLOW' | 'DENY';
  rootSessionId?: string;
}

/**
 * One background password check at the token endpoint: five events, one request.
 *
 * @param at - ISO time of the check.
 * @param options - Client, outcome.
 */
export function passportCheck(at: string, options: CheckOptions = {}): SystemLogEvent[] {
  const client = clientOf(options.client ?? MAC_AGENT);
  const transaction = { id: `txFAKE-${at}`, type: 'WEB' };
  const authenticationContext = {
    externalSessionId: options.rootSessionId ?? `idxFAKE-${at}`,
    rootSessionId: options.rootSessionId ?? `idxFAKE-${at}`,
  };
  const debugContext = { debugData: { requestUri: '/oauth2/v1/token' } };
  const common = { client, transaction, authenticationContext, debugContext };
  const factor = fakeEvent({
    ...common,
    published: at,
    eventType: 'user.authentication.auth_via_mfa',
    outcome: options.failed
      ? { result: 'FAILURE', reason: 'INVALID_CREDENTIALS' }
      : { result: 'SUCCESS' },
    actor: ALEX,
    target: [
      ALEX,
      { id: 'laeFAKEpassword', type: 'AuthenticatorEnrollment', displayName: 'Password' },
    ],
    authenticationContext: {
      ...authenticationContext,
      authenticationProvider: 'FACTOR_PROVIDER',
      credentialProvider: 'OKTA_CREDENTIAL_PROVIDER',
    },
  });
  if (options.failed) return [factor];
  const policy = options.policy ?? 'ALLOW';
  return [
    factor,
    fakeEvent({
      ...common,
      published: at,
      eventType: 'policy.evaluate_sign_on',
      outcome: { result: policy, reason: `Sign-on policy evaluation resulted in ${policy}` },
      actor: ALEX,
      target: [
        PASSPORT_APP,
        { id: 'rulFAKEcatchall', type: 'Rule', displayName: 'Catch-all Rule' },
      ],
    }),
    ...(policy === 'ALLOW'
      ? [
          fakeEvent({
            ...common,
            published: at,
            eventType: 'user.authentication.sso',
            outcome: { result: 'SUCCESS' },
            actor: ALEX,
            target: [PASSPORT_APP, { id: '0uaFAKEappuser', type: 'AppUser' }],
          }),
          fakeEvent({
            ...common,
            published: at,
            eventType: 'app.oauth2.token.grant.id_token',
            outcome: { result: 'SUCCESS' },
            actor: { ...PASSPORT_APP, type: 'PublicClientApp' },
            target: [ALEX],
          }),
          fakeEvent({
            ...common,
            published: at,
            eventType: 'app.oauth2.token.grant.access_token',
            outcome: { result: 'SUCCESS' },
            actor: { ...PASSPORT_APP, type: 'PublicClientApp' },
            target: [ALEX],
          }),
        ]
      : []),
  ];
}

/** Options for an interactive sign-in. */
export interface SignInOptions {
  client?: FakeClient;
  failed?: string;
  session?: string;
  apps?: Array<{ app: typeof SLACK_APP; at: string }>;
  behaviors?: string;
  risk?: string;
  threatSuspected?: 'true' | 'false';
}

/**
 * A browser sign-in: a session start and the apps opened in that session.
 *
 * @param at - ISO time of the session start.
 * @param options - Client, failure reason, apps, Okta's verdicts.
 */
export function browserSignIn(at: string, options: SignInOptions = {}): SystemLogEvent[] {
  const client = clientOf(options.client ?? MAC_CHROME);
  const session = options.failed ? undefined : (options.session ?? `idxFAKE-web-${at}`);
  const authenticationContext = session
    ? { externalSessionId: session, rootSessionId: session }
    : {};
  const start = fakeEvent({
    published: at,
    eventType: 'user.session.start',
    outcome: options.failed ? { result: 'FAILURE', reason: options.failed } : { result: 'SUCCESS' },
    actor: ALEX,
    client,
    transaction: { id: `txFAKE-web-${at}`, type: 'WEB' },
    authenticationContext,
    debugContext: {
      debugData: {
        requestUri: '/idp/idx/identify',
        behaviors: options.behaviors,
        risk: options.risk,
        threatSuspected: options.threatSuspected,
      },
    },
  });
  const opens = (options.apps ?? []).map(({ app, at: openedAt }) =>
    fakeEvent({
      published: openedAt,
      eventType: 'user.authentication.sso',
      outcome: { result: 'SUCCESS' },
      actor: ALEX,
      client,
      transaction: { id: `txFAKE-sso-${openedAt}`, type: 'WEB' },
      authenticationContext,
      debugContext: { debugData: { requestUri: '/app/slack/sso/saml' } },
      target: [app, { id: '0uaFAKEappuser', type: 'AppUser' }],
    }),
  );
  return [start, ...opens];
}
