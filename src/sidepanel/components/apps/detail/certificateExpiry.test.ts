/**
 * Unit tests for the signing-certificate fact: the warning and danger
 * thresholds, and every way the date is withheld as "not reported".
 */
import { describe, it, expect } from 'vitest';
import {
  CERTIFICATE_WARNING_DAYS,
  certificateExpiry,
  hasSigningCertificate,
} from './certificateExpiry';

const NOW = Date.parse('2026-11-04T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (offsetDays: number) => new Date(NOW + offsetDays * DAY).toISOString();
const KID = 'FAKEkid1';

describe('certificateExpiry', () => {
  it('is ok at and beyond the warning threshold', () => {
    expect(
      certificateExpiry([{ kid: KID, expiresAt: at(CERTIFICATE_WARNING_DAYS) }], KID, NOW),
    ).toEqual({
      kind: 'expires',
      expiresAt: at(CERTIFICATE_WARNING_DAYS),
      daysLeft: 30,
      severity: 'ok',
    });
  });

  it('warns under 30 days', () => {
    const result = certificateExpiry([{ kid: KID, expiresAt: at(29.5) }], KID, NOW);
    expect(result).toMatchObject({ kind: 'expires', daysLeft: 29, severity: 'warning' });
  });

  it('warns with zero days left inside the last day', () => {
    const result = certificateExpiry([{ kid: KID, expiresAt: at(0.25) }], KID, NOW);
    expect(result).toMatchObject({ daysLeft: 0, severity: 'warning' });
  });

  it('is danger once expired, including at the exact instant', () => {
    expect(certificateExpiry([{ kid: KID, expiresAt: at(0) }], KID, NOW)).toMatchObject({
      severity: 'danger',
    });
    expect(certificateExpiry([{ kid: KID, expiresAt: at(-3) }], KID, NOW)).toMatchObject({
      daysLeft: -3,
      severity: 'danger',
    });
  });

  it('reads the key the app signs with, not the first key', () => {
    const result = certificateExpiry(
      [
        { kid: 'FAKEold', expiresAt: at(-100) },
        { kid: KID, expiresAt: at(200) },
      ],
      KID,
      NOW,
    );
    expect(result).toMatchObject({ severity: 'ok', daysLeft: 200 });
  });

  it.each([
    ['no signing key id', [{ kid: KID, expiresAt: at(10) }], undefined],
    ['no key with that id', [{ kid: 'FAKEother', expiresAt: at(10) }], KID],
    ['no keys at all', [], KID],
    ['a key with no date', [{ kid: KID }], KID],
    ['a date that does not parse', [{ kid: KID, expiresAt: 'not a date' }], KID],
  ])('is not reported with %s', (_label, keys, kid) => {
    expect(certificateExpiry(keys, kid, NOW)).toEqual({ kind: 'not-reported' });
  });
});

describe('hasSigningCertificate', () => {
  it('is true with a signing key id, whatever the mode', () => {
    expect(hasSigningCertificate(KID, 'BOOKMARK')).toBe(true);
  });

  it.each(['SAML_2_0', 'SAML_1_1', 'WS_FEDERATION', 'OPENID_CONNECT'])(
    'is true for %s without a key id',
    (mode) => {
      expect(hasSigningCertificate(undefined, mode)).toBe(true);
    },
  );

  it('is false for a mode that does not sign, or no mode', () => {
    expect(hasSigningCertificate(undefined, 'BOOKMARK')).toBe(false);
    expect(hasSigningCertificate(undefined, undefined)).toBe(false);
  });
});
