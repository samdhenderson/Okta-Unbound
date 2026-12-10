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

const leadOf = (p: OktaPolicyListItem) => policyIdentity(p).summary.lead;

describe('policyIdentity', () => {
  it('names the policy and keys on its id, with no Admin Console link', () => {
    const identity = policyIdentity(policy());
    expect(identity.name).toBe('Any two factors');
    expect(identity.key).toBe('rstFAKE000000000001');
    expect(identity.id).toBe('rstFAKE000000000001');
    expect(identity.link).toBeUndefined();
  });

  it('falls back to the id when the policy has no name', () => {
    expect(policyIdentity(policy({ name: undefined })).name).toBe('rstFAKE000000000001');
  });

  it('states the status in the panel’s words', () => {
    expect(leadOf(policy()).mark).toEqual({ tone: 'success', text: 'Active' });
    expect(leadOf(policy({ status: 'INACTIVE' })).mark).toMatchObject({ text: 'Inactive' });
  });

  it('withholds a status it does not know rather than printing the code', () => {
    const lead = leadOf(policy({ status: 'SOMETHING_NEW' }));
    expect(lead.mark).toBeUndefined();
    expect(JSON.stringify(lead)).not.toContain('SOMETHING_NEW');
  });

  it('names the kind from _embedded, and omits it when Okta does not say', () => {
    expect(leadOf(policy({ _embedded: { resourceType: 'APP' } })).traits).toContain('App sign-in');
    expect(
      leadOf(policy({ _embedded: { resourceType: 'END_USER_ACCOUNT_MANAGEMENT' } })).traits,
    ).toContain('Account management');
    expect(leadOf(policy()).traits).toEqual(['Priority 1']);
  });

  it('states priority only when reported, and System only for a system policy', () => {
    expect(leadOf(policy()).traits).toContain('Priority 1');
    expect(leadOf(policy({ priority: null })).traits).toEqual([]);
    expect(leadOf(policy()).traits).not.toContain('System policy');
    expect(leadOf(policy({ system: true })).traits).toContain('System policy');
  });

  it('states no timestamps: they are the About section’s', () => {
    expect(
      JSON.stringify(policyIdentity(policy({ lastUpdated: '2025-04-01T00:00:00.000Z' })).summary),
    ).not.toMatch(/Created|Updated|20\d\d/);
  });

  it('leaves the description to the rung body', () => {
    expect(
      JSON.stringify(policyIdentity(policy({ description: 'Requires two factors' })).summary),
    ).not.toContain('Requires two factors');
  });
});
