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
import type {
  EntityIdentityDescriptor,
  IdentityFact,
  IdentityRow,
} from '../../shared/identityDescriptor';
import type { BadgeVariant } from '../../shared/Badge';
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

/** A counted fact, its label pluralised to match. */
const metric = (
  icon: Extract<IdentityFact, { kind: 'metric' }>['icon'],
  n: number,
  singular: string,
  plural: string,
  title: string,
): Extract<IdentityFact, { kind: 'metric' }> => ({
  kind: 'metric',
  icon,
  value: n.toLocaleString(),
  label: n === 1 ? singular : plural,
  title,
});

/** How the certificate's severity reads as a status dot. */
const CERTIFICATE_VARIANT: Record<'ok' | 'warning' | 'danger', BadgeVariant> = {
  ok: 'neutral',
  warning: 'warning',
  danger: 'danger',
};

/**
 * The certificate fact. Its words carry the state on their own ("Expired",
 * "Expires in 12 days"), so the dot's colour is never the only signal.
 */
function certificateFact(certificate: CertificateExpiry): IdentityFact {
  if (certificate.kind === 'not-reported') {
    return { kind: 'text', label: 'Certificate', text: 'Expiry not reported' };
  }
  const date = formatDateShort(certificate.expiresAt);
  let text: string;
  if (certificate.severity === 'danger') text = `Expired ${date}`;
  else if (certificate.severity === 'warning') {
    text =
      certificate.daysLeft === 0
        ? `Expires within a day, ${date}`
        : `Expires in ${certificate.daysLeft} ${certificate.daysLeft === 1 ? 'day' : 'days'}, ${date}`;
  } else text = `Expires ${date}`;
  return {
    kind: 'status',
    label: 'Certificate',
    variant: CERTIFICATE_VARIANT[certificate.severity],
    text,
  };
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
 * Rows are identity (status, sign-on mode, id), then the assignment counts,
 * then the certificate.
 *
 * @param app - The app being browsed.
 * @param facts - What has been read about it. A fact not yet read is left out of the rows.
 * @returns The descriptor the Apps tab hands to `PageHeader`.
 *
 * @example
 * ```ts
 * appIdentity(app, { groupCount: 6, certificate });
 * // rows → [[Status ● Active · Sign-on SAML 2.0 · id], [6 groups], [Certificate ● Expires 12 Mar 2027]]
 * ```
 */
export function appIdentity(
  app: OktaAppListItem,
  facts: AppIdentityFacts = {},
): EntityIdentityDescriptor {
  const identityRow: IdentityRow = [];
  if (app.status) {
    identityRow.push({
      kind: 'status',
      label: 'Status',
      variant: appStatusVariant(app.status),
      text: appStatusWord(app.status),
    });
  }
  if (app.signOnMode) {
    identityRow.push({ kind: 'text', label: 'Sign-on', text: signOnModeLabel(app.signOnMode) });
  }
  identityRow.push({ kind: 'id', value: app.id, copyLabel: 'Copy app id' });

  const counts: IdentityRow = [];
  if (facts.groupCount !== undefined) {
    counts.push(
      metric('users', facts.groupCount, 'group', 'groups', 'Groups this app is assigned to'),
    );
  }
  if (facts.individualCount !== undefined) {
    counts.push(
      metric(
        'user',
        facts.individualCount,
        'individual assignment',
        'individual assignments',
        'People assigned this app directly, not only through a group',
      ),
    );
  }

  const certificate: IdentityRow = facts.certificate ? [certificateFact(facts.certificate)] : [];

  return {
    key: app.id,
    name: appDisplayLabel(app),
    rows: [identityRow, counts, certificate],
    link: { type: 'app', id: app.id, name: app.name },
  };
}
