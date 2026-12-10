/**
 * @module sidepanel/components/apps/detail/appIdentity
 * @description Turns an app into the header's identity descriptor.
 *
 * @remarks
 * - The one place an app's header vocabulary is decided: its status, how its sign-on mode
 *   reads, its two assignment counts and its signing certificate.
 * - Pure: an app row and the facts read about it in, plain data out, no JSX and no
 *   `oktaOrigin`.
 * - The address bar takes the name, id and Admin Console link from the same descriptor, so the
 *   two never disagree.
 * - A fact not yet read is omitted, never zero. The group count waits for the group
 *   assignments, the individual count for *Count people*, the certificate for the key read.
 *
 * @see docs/page-shell.md
 */
import type { OktaAppListItem } from '../../../../shared/schemas/okta';
import {
  summaryCount,
  type EntityIdentityDescriptor,
  type SummaryCount,
  type SummaryNotice,
} from '../../shared/identityDescriptor';
import { appDisplayLabel, appStatusVariant } from '../appFilters';
import { formatDateShort } from '../../../../shared/utils/dateFormat';
import type { CertificateExpiry } from './certificateExpiry';

/** Okta's sign-on modes, as an admin reads them in the Admin Console. */
const SIGN_ON_MODE_LABELS: Record<string, string> = {
  SAML_2_0: 'SAML 2.0',
  SAML_1_1: 'SAML 1.1',
  OPENID_CONNECT: 'OpenID Connect',
  WS_FEDERATION: 'WS-Federation',
  BOOKMARK: 'Bookmark',
  SECURE_PASSWORD_STORE: 'Secure password store',
  AUTO_LOGIN: 'Auto login',
  BROWSER_PLUGIN: 'Browser plugin',
  BASIC_AUTH: 'Basic auth',
};

/**
 * A sign-on mode as an admin reads it. A mode this map does not know reads as
 * Okta's own code rather than as a guess at its name.
 */
export function signOnModeLabel(mode: string): string {
  return SIGN_ON_MODE_LABELS[mode] ?? mode;
}

/**
 * `ACTIVE` → `Active`: Okta's status code in sentence case. It is the one word for an
 * app's status, on the list row and the header alike.
 *
 * @param status - The status as Okta reported it.
 * @returns The word.
 */
export function appStatusWord(status: string): string {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

/** How the certificate's severity tones its notice. */
const CERTIFICATE_TONE: Record<'ok' | 'warning' | 'danger', SummaryNotice['tone']> = {
  ok: 'neutral',
  warning: 'warning',
  danger: 'danger',
};

/**
 * The certificate notice. Its words carry the state on their own ("expired",
 * "expires in 12 days"), so the colour is never the only signal.
 */
function certificateNotice(certificate: CertificateExpiry): SummaryNotice {
  if (certificate.kind === 'not-reported') {
    return { tone: 'neutral', text: 'Signing certificate expiry not reported by Okta' };
  }
  const date = formatDateShort(certificate.expiresAt);
  let text: string;
  if (certificate.severity === 'danger') text = `Signing certificate expired ${date}`;
  else if (certificate.severity === 'warning') {
    text =
      certificate.daysLeft === 0
        ? `Signing certificate expires within a day, ${date}`
        : `Signing certificate expires in ${certificate.daysLeft} ${certificate.daysLeft === 1 ? 'day' : 'days'}, ${date}`;
  } else text = `Signing certificate expires ${date}`;
  return { tone: CERTIFICATE_TONE[certificate.severity], text };
}

/** What has been read about the app beyond its own row. Each is omitted until read. */
export interface AppIdentityFacts {
  /** Groups assigned to the app. */
  groupCount?: number;
  /** People with an individual (`scope: USER`) assignment, once counted. */
  individualCount?: number;
  /** The signing certificate's expiry, once read; omitted for an app that does not sign. */
  certificate?: CertificateExpiry;
}

/**
 * Build the header identity descriptor for an app.
 *
 * The lead is the status, then the sign-on mode; the counts are the two assignment counts;
 * the notice is the signing certificate.
 *
 * @param app - The app being browsed.
 * @param facts - What has been read about it. A fact not yet read is left out.
 * @returns The descriptor the Apps tab hands to `PageHeader`.
 *
 * @example
 * ```ts
 * appIdentity(app, { groupCount: 6, certificate }).summary;
 * // → ● Active · SAML 2.0  |  6 assigned groups
 * //   Signing certificate expires 12 Mar 2027
 * ```
 */
export function appIdentity(
  app: OktaAppListItem,
  facts: AppIdentityFacts = {},
): EntityIdentityDescriptor {
  const counts: SummaryCount[] = [];
  if (facts.groupCount !== undefined) {
    counts.push(summaryCount(facts.groupCount, 'assigned group'));
  }
  if (facts.individualCount !== undefined) {
    counts.push(summaryCount(facts.individualCount, 'individual assignment'));
  }

  return {
    key: app.id,
    name: appDisplayLabel(app),
    id: app.id,
    summary: {
      lead: {
        mark: app.status
          ? { tone: appStatusVariant(app.status), text: appStatusWord(app.status) }
          : undefined,
        traits: app.signOnMode ? [signOnModeLabel(app.signOnMode)] : [],
      },
      counts,
      notice: facts.certificate ? certificateNotice(facts.certificate) : undefined,
    },
    link: { type: 'app', id: app.id, name: app.name },
  };
}
