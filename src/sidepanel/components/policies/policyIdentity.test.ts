/**
 * @module sidepanel/components/policies/policyIdentity.test
 * @description The policy header's identity descriptor: what it states, in the
 * panel's words, and what it omits when Okta did not report it.
 */
import { describe, it, expect } from 'vitest';
import { policyIdentity } from './policyIdentity';
import type { OktaPolicyListItem } from '../../../shared/schemas/okta';

const policy = (over: Partial<OktaPolicyListItem> = {}): OktaPolicyListItem => ({
  id: 'rstFAKE000000000001',
  name: 'Any two factors',
  status: 'ACTIVE',
  type: 'ACCESS_POLICY',
  priority: 1,
  system: false,
  created: '2025-03-04T00:00:00.000Z',
  ...over,
});

const facts = (p: OktaPolicyListItem) => policyIdentity(p).rows.flat();

describe('policyIdentity', () => {
  it('names the policy and keys on its id, with no Admin Console link', () => {
    const identity = policyIdentity(policy());
    expect(identity.name).toBe('Any two factors');
    expect(identity.key).toBe('rstFAKE000000000001');
    expect(identity.link).toBeUndefined();
  });

  it('falls back to the id when the policy has no name', () => {
    expect(policyIdentity(policy({ name: undefined })).name).toBe('rstFAKE000000000001');
  });

  it('states the status in the panel’s words', () => {
    expect(facts(policy())).toContainEqual({
      kind: 'status',
      label: 'Status',
      variant: 'success',
      text: 'Active',
    });
    expect(facts(policy({ status: 'INACTIVE' }))).toContainEqual(
      expect.objectContaining({ kind: 'status', text: 'Inactive' }),
    );
  });

  it('withholds a status it does not know rather than printing the code', () => {
    const shown = facts(policy({ status: 'SOMETHING_NEW' }));
    expect(shown.some((f) => f.kind === 'status')).toBe(false);
    expect(JSON.stringify(shown)).not.toContain('SOMETHING_NEW');
  });

  it('names the kind from _embedded, and omits it when Okta does not say', () => {
    expect(facts(policy({ _embedded: { resourceType: 'APP' } }))).toContainEqual(
      expect.objectContaining({ label: 'Kind', text: 'App sign-in' }),
    );
    expect(
      facts(policy({ _embedded: { resourceType: 'END_USER_ACCOUNT_MANAGEMENT' } })),
    ).toContainEqual(expect.objectContaining({ label: 'Kind', text: 'Account management' }));
    expect(facts(policy()).some((f) => f.kind === 'text' && f.label === 'Kind')).toBe(false);
  });

  it('states priority only when reported, and System only for a system policy', () => {
    expect(facts(policy())).toContainEqual(
      expect.objectContaining({ label: 'Priority', text: '1' }),
    );
    expect(
      facts(policy({ priority: null })).some((f) => f.kind === 'text' && f.label === 'Priority'),
    ).toBe(false);
    expect(facts(policy()).some((f) => f.kind === 'text' && f.text === 'System')).toBe(false);
    expect(facts(policy({ system: true }))).toContainEqual(
      expect.objectContaining({ label: 'Origin', text: 'System' }),
    );
  });

  it('omits a timestamp Okta did not report', () => {
    expect(
      facts(policy({ created: null })).some((f) => f.kind === 'text' && f.label === 'Created'),
    ).toBe(false);
  });

  it('leaves the description to the rung body: a fact cell would truncate prose', () => {
    expect(JSON.stringify(facts(policy({ description: 'Requires two factors' })))).not.toContain(
      'Requires two factors',
    );
  });
});
