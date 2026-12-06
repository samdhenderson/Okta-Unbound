/**
 * @module sidepanel/demo/factors
 * @description Who has enrolled which MFA factors in the demo org, derived from each user's
 * attributes and never asserted.
 *
 * @remarks
 * - Every user's factor set is computed from status, employee type, department and title
 *   through a seeded PRNG, so the coverage breakdown the panel renders is a consequence of
 *   the org. The coverage scene counts people with no second factor and filters the member
 *   list to exactly those people, so asserted factor data would drift from derived
 *   membership. The same discipline applies in {@link module:sidepanel/demo/memberships}.
 * - The population's shape: `STAGED` and `PROVISIONED` users have enrolled nothing, which
 *   is what those statuses mean. `DEPROVISIONED` users keep no active factors. Contractors
 *   skew unenrolled, Security/IT/admins carry Fastpass and a security key, and everyone
 *   else lands on a long tail with SMS still present in numbers.
 * - Import order is `org → users → factors`. This module must not import from
 *   `./snapshot` or `./memberships`, or the graph gains a cycle.
 */
import type { OktaFactor, OktaUser } from '../../shared/types';
import { SeededRandom, fakeId } from './org';
import { demoUsers } from './users';

/**
 * The factor kinds the demo org issues, as raw `factorType`/`provider` pairs
 * rather than labels, so the panel's own
 * {@link module:shared/utils/mfaUtils.factorLabel} does the naming.
 */
const FACTOR_KINDS = {
  fastpass: { factorType: 'signed_nonce', provider: 'OKTA' },
  push: { factorType: 'push', provider: 'OKTA' },
  oktaTotp: { factorType: 'token:software:totp', provider: 'OKTA' },
  googleTotp: { factorType: 'token:software:totp', provider: 'GOOGLE' },
  webauthn: { factorType: 'webauthn', provider: 'FIDO' },
  sms: { factorType: 'sms', provider: 'OKTA' },
  email: { factorType: 'email', provider: 'OKTA' },
} as const;

/** A factor kind's key. */
type FactorKind = keyof typeof FACTOR_KINDS;

/** Departments whose people are issued hardware and Fastpass as a matter of course. */
const HARDENED_DEPARTMENTS = new Set(['Security', 'IT']);

/**
 * Statuses that cannot hold an active factor: `STAGED` and `PROVISIONED` have
 * not finished activating, `DEPROVISIONED` has been torn down. Treating any of
 * them as an enrollment gap would overstate the finding.
 */
const UNENROLLABLE_STATUSES = new Set(['STAGED', 'PROVISIONED', 'DEPROVISIONED']);

/**
 * Build one user's factor list.
 *
 * @param user - The user to derive factors for.
 * @param rng - The shared sequence, so the whole org is one deterministic draw.
 * @param ordinal - The user's 1-based position in `demoUsers`; it numbers the factor ids.
 * @returns Zero or more factors, in the shape Okta's `/factors` endpoint returns.
 */
function factorsFor(user: OktaUser, rng: SeededRandom, ordinal: number): OktaFactor[] {
  const kinds: FactorKind[] = [];

  const isContractor = user.profile.employeeType === 'CONTRACTOR';
  const hardened =
    HARDENED_DEPARTMENTS.has(user.profile.department ?? '') ||
    /(^|\s)(Head|Director|VP|Chief)(\s|$)/.test(user.profile.title ?? '');

  // Draw for every user, enrolled or not, so adding a status to
  // UNENROLLABLE_STATUSES cannot shift everyone else's factors underneath it.
  const roll = rng.next();
  const secondRoll = rng.next();
  const thirdRoll = rng.next();

  if (UNENROLLABLE_STATUSES.has(user.status)) return [];

  if (hardened) {
    kinds.push('fastpass', 'webauthn');
    if (secondRoll < 0.4) kinds.push('push');
  } else if (isContractor) {
    // The long tail this scene exists to find. Roughly a third have nothing.
    if (roll < 0.34) return [];
    if (roll < 0.7) kinds.push('sms');
    else kinds.push('googleTotp');
    if (secondRoll < 0.15) kinds.push('email');
  } else {
    if (roll < 0.08) return [];
    if (roll < 0.5) kinds.push('push');
    else if (roll < 0.72) kinds.push('fastpass');
    else if (roll < 0.88) kinds.push('oktaTotp');
    else kinds.push('sms');

    if (secondRoll < 0.36) kinds.push(thirdRoll < 0.5 ? 'sms' : 'oktaTotp');
    if (secondRoll > 0.94) kinds.push('webauthn');
  }

  // Deduplicate: the draws above can legitimately land on the same kind twice,
  // and Okta does not return two enrollments of one factor type per user.
  const unique = [...new Set(kinds)];
  return unique.map((kind, i) => ({
    id: fakeId('ufs', ordinal * 10 + i),
    factorType: FACTOR_KINDS[kind].factorType,
    provider: FACTOR_KINDS[kind].provider,
    status: 'ACTIVE',
  }));
}

function buildFactors(): Map<string, OktaFactor[]> {
  // A seed of its own, so factor data cannot shift if the user or membership
  // generators change how many values they draw.
  const rng = new SeededRandom(0x4d4641);
  const byUser = new Map<string, OktaFactor[]>();
  demoUsers.forEach((user, i) => {
    byUser.set(user.id, factorsFor(user, rng, i + 1));
  });
  return byUser;
}

/** Every demo user's active factors, keyed by user id. Built once at module load. */
export const demoFactorsByUser: ReadonlyMap<string, OktaFactor[]> = buildFactors();

/**
 * The factors for one user.
 *
 * @param userId - An Okta user id.
 * @returns The user's active factors, or an empty array for an unknown user, which is
 * what Okta returns for a user who has enrolled nothing.
 */
export function demoFactorsFor(userId: string): OktaFactor[] {
  return demoFactorsByUser.get(userId) ?? [];
}
