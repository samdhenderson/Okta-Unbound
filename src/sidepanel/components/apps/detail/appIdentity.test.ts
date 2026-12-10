/**
 * Unit tests for the app header's identity descriptor: which facts appear,
 * that an unread count is omitted rather than shown as zero, and how the
 * certificate notice reads in each state.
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

  it('leads with status and sign-on mode, and hands the id to the address bar', () => {
    const descriptor = appIdentity(APP);
    expect(descriptor.summary.lead).toEqual({
      mark: { tone: 'success', text: 'Active' },
      traits: ['SAML 2.0'],
    });
    expect(descriptor.id).toBe('0oaFAKEacmecrm');
  });

  it('omits status and sign-on when Okta did not report them', () => {
    const descriptor = appIdentity({ id: '0oaFAKE2' } as OktaAppListItem);
    expect(descriptor.summary.lead).toEqual({ mark: undefined, traits: [] });
    expect(descriptor.id).toBe('0oaFAKE2');
  });

  it('omits unread counts rather than drawing a zero', () => {
    const { summary } = appIdentity(APP, {});
    expect(summary.counts).toEqual([]);
    expect(summary.notice).toBeUndefined();
  });

  it('draws a counted zero as zero', () => {
    expect(appIdentity(APP, { groupCount: 0, individualCount: 0 }).summary.counts).toEqual([
      { value: '0', label: 'assigned groups' },
      { value: '0', label: 'individual assignments' },
    ]);
  });

  it('agrees the count labels in number', () => {
    expect(appIdentity(APP, { groupCount: 1, individualCount: 1 }).summary.counts).toEqual([
      { value: '1', label: 'assigned group' },
      { value: '1', label: 'individual assignment' },
    ]);
  });

  it('reads a certificate Okta gave no date for as not reported', () => {
    expect(appIdentity(APP, { certificate: { kind: 'not-reported' } }).summary.notice).toEqual({
      tone: 'neutral',
      text: 'Signing certificate expiry not reported by Okta',
    });
  });

  it.each([
    ['ok', 200, 'neutral', `Signing certificate expires ${formatDateShort(EXPIRES)}`],
    [
      'warning',
      12,
      'warning',
      `Signing certificate expires in 12 days, ${formatDateShort(EXPIRES)}`,
    ],
    ['warning', 1, 'warning', `Signing certificate expires in 1 day, ${formatDateShort(EXPIRES)}`],
    [
      'warning',
      0,
      'warning',
      `Signing certificate expires within a day, ${formatDateShort(EXPIRES)}`,
    ],
    ['danger', -4, 'danger', `Signing certificate expired ${formatDateShort(EXPIRES)}`],
  ] as const)('reads a %s certificate with %d days left', (severity, daysLeft, tone, text) => {
    expect(
      appIdentity(APP, {
        certificate: { kind: 'expires', expiresAt: EXPIRES, daysLeft, severity },
      }).summary.notice,
    ).toEqual({ tone, text });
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
