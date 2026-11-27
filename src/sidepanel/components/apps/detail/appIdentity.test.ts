/**
 * Unit tests for the app header's identity descriptor: which facts appear,
 * that an unread count is omitted rather than shown as zero, and how the
 * certificate fact reads in each state.
 */
import { describe, it, expect } from 'vitest';
import type { OktaAppListItem } from '../../../../shared/schemas/okta';
import { formatDateShort } from '../../../../shared/utils/dateFormat';
import { appIdentity, signOnModeLabel } from './appIdentity';

const APP = {
  id: '0oaFAKEacmecrm',
  name: 'acme_crm',
  label: 'Acme CRM',
  status: 'ACTIVE',
  signOnMode: 'SAML_2_0',
} as OktaAppListItem;

const EXPIRES = '2027-03-12T00:00:00.000Z';

describe('appIdentity', () => {
  it('names the app, keys it by id, and links it', () => {
    const descriptor = appIdentity(APP);
    expect(descriptor.key).toBe('0oaFAKEacmecrm');
    expect(descriptor.name).toBe('Acme CRM');
    expect(descriptor.link).toEqual({ type: 'app', id: '0oaFAKEacmecrm', name: 'acme_crm' });
  });

  it('states status, sign-on mode and id on the first row', () => {
    expect(appIdentity(APP).rows[0]).toEqual([
      { kind: 'status', label: 'Status', variant: 'success', text: 'Active' },
      { kind: 'text', label: 'Sign-on', text: 'SAML 2.0' },
      { kind: 'id', value: '0oaFAKEacmecrm', copyLabel: 'Copy app id' },
    ]);
  });

  it('omits status and sign-on when Okta did not report them', () => {
    expect(appIdentity({ id: '0oaFAKE2' } as OktaAppListItem).rows[0]).toEqual([
      { kind: 'id', value: '0oaFAKE2', copyLabel: 'Copy app id' },
    ]);
  });

  it('omits unread counts rather than drawing a zero', () => {
    const descriptor = appIdentity(APP, {});
    expect(descriptor.rows[1]).toEqual([]);
    expect(descriptor.rows[2]).toEqual([]);
  });

  it('draws a counted zero as zero', () => {
    const [groups, individual] = appIdentity(APP, { groupCount: 0, individualCount: 0 }).rows[1];
    expect(groups).toMatchObject({ kind: 'metric', value: '0', label: 'groups' });
    expect(individual).toMatchObject({
      kind: 'metric',
      value: '0',
      label: 'individual assignments',
    });
  });

  it('agrees the count labels in number', () => {
    const [groups, individual] = appIdentity(APP, { groupCount: 1, individualCount: 1 }).rows[1];
    expect(groups).toMatchObject({ value: '1', label: 'group' });
    expect(individual).toMatchObject({ value: '1', label: 'individual assignment' });
  });

  it('reads a certificate Okta gave no date for as not reported', () => {
    expect(appIdentity(APP, { certificate: { kind: 'not-reported' } }).rows[2]).toEqual([
      { kind: 'text', label: 'Certificate', text: 'Expiry not reported' },
    ]);
  });

  it.each([
    ['ok', 200, 'neutral', `Expires ${formatDateShort(EXPIRES)}`],
    ['warning', 12, 'warning', `Expires in 12 days, ${formatDateShort(EXPIRES)}`],
    ['warning', 1, 'warning', `Expires in 1 day, ${formatDateShort(EXPIRES)}`],
    ['warning', 0, 'warning', `Expires within a day, ${formatDateShort(EXPIRES)}`],
    ['danger', -4, 'danger', `Expired ${formatDateShort(EXPIRES)}`],
  ] as const)('reads a %s certificate with %d days left', (severity, daysLeft, variant, text) => {
    expect(
      appIdentity(APP, {
        certificate: { kind: 'expires', expiresAt: EXPIRES, daysLeft, severity },
      }).rows[2],
    ).toEqual([{ kind: 'status', label: 'Certificate', variant, text }]);
  });
});

describe('signOnModeLabel', () => {
  it('reads known modes as the Admin Console names them', () => {
    expect(signOnModeLabel('OPENID_CONNECT')).toBe('OpenID Connect');
    expect(signOnModeLabel('WS_FEDERATION')).toBe('WS-Federation');
  });

  it("reads an unknown mode as Okta's own code, not a guess", () => {
    expect(signOnModeLabel('FAKE_NEW_MODE')).toBe('FAKE_NEW_MODE');
  });
});
