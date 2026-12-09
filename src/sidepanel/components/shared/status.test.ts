/**
 * Pins every known Okta user status to its canonical variant and its word, plus the
 * fallbacks for unknown statuses.
 */
import { describe, it, expect } from 'vitest';
import { userStatusVariant, userStatusWord } from './status';

describe('userStatusVariant', () => {
  it.each([
    ['ACTIVE', 'success'],
    ['PROVISIONED', 'info'],
    ['STAGED', 'neutral'],
    ['SUSPENDED', 'warning'],
    ['RECOVERY', 'info'],
    ['PASSWORD_EXPIRED', 'warning'],
    ['LOCKED_OUT', 'danger'],
    ['DEPROVISIONED', 'danger'],
  ] as const)('maps %s to %s', (status, variant) => {
    expect(userStatusVariant(status)).toBe(variant);
  });

  it('falls back to neutral for an unknown status', () => {
    expect(userStatusVariant('SOMETHING_NEW')).toBe('neutral');
    expect(userStatusVariant('')).toBe('neutral');
  });

  it('never returns the banned "error" vocabulary', () => {
    const statuses = [
      'ACTIVE',
      'PROVISIONED',
      'STAGED',
      'SUSPENDED',
      'RECOVERY',
      'PASSWORD_EXPIRED',
      'LOCKED_OUT',
      'DEPROVISIONED',
      'UNKNOWN',
    ];
    for (const status of statuses) {
      expect(userStatusVariant(status)).not.toBe('error');
    }
  });
});

describe('userStatusWord', () => {
  it.each([
    ['ACTIVE', 'Active'],
    ['PROVISIONED', 'Pending activation'],
    ['RECOVERY', 'Password reset'],
    ['PASSWORD_EXPIRED', 'Password expired'],
    ['LOCKED_OUT', 'Locked out'],
    ['DEPROVISIONED', 'Deactivated'],
  ] as const)('says %s as "%s"', (status, word) => {
    expect(userStatusWord(status)).toBe(word);
  });

  it("reads an unknown status as Okta's own code, not a guess", () => {
    expect(userStatusWord('SOMETHING_NEW')).toBe('SOMETHING_NEW');
  });
});
