/**
 * @module guide/chapters/policies/fixtures
 * @description The Policies chapter's fixtures: the three policies its scenes follow with the rules Okta would list for each, and the card stack's gap.
 * @see docs/guide.md
 */
import type { OktaPolicyListItem, OktaPolicyRule } from '../../../shared/schemas/okta';

/** One policy and the rules Okta would list for it. */
export interface PolicyFixture {
  policy: OktaPolicyListItem;
  rules: OktaPolicyRule[];
}

/** The policy most of the demo org's apps sit behind. */
export const twoFactors: PolicyFixture = {
  policy: {
    id: 'rstFAKE000000000001',
    name: 'Any two factors',
    status: 'ACTIVE',
    type: 'ACCESS_POLICY',
    priority: 1,
    description: 'Requires two factors for high-risk applications',
    system: false,
  },
  rules: [
    { id: '0prFAKE000000000011', name: 'Trusted device, no prompt', status: 'ACTIVE', priority: 1 },
    {
      id: '0prFAKE000000000012',
      name: 'Contractors: prompt every time',
      status: 'ACTIVE',
      priority: 2,
    },
    {
      id: '0prFAKE000000000013',
      name: 'Catch-all Rule',
      status: 'ACTIVE',
      priority: 3,
      system: true,
    },
  ],
};

/** A policy someone switched off. It stays in the list so you can see it is off. */
const legacyVpn: PolicyFixture = {
  policy: {
    id: 'rstFAKE000000000002',
    name: 'Legacy VPN',
    status: 'INACTIVE',
    type: 'ACCESS_POLICY',
    priority: 2,
    description: 'Password only, for the appliance that is being retired',
    system: false,
  },
  rules: [
    {
      id: '0prFAKE000000000021',
      name: 'Catch-all Rule',
      status: 'ACTIVE',
      priority: 1,
      system: true,
    },
  ],
};

/** Okta's own default. Every app that names no other policy lands here. */
const defaultPolicy: PolicyFixture = {
  policy: {
    id: 'rstFAKE000000000003',
    name: 'Default Policy',
    status: 'ACTIVE',
    type: 'ACCESS_POLICY',
    priority: 99,
    system: true,
  },
  rules: [
    {
      id: '0prFAKE000000000031',
      name: 'Catch-all Rule',
      status: 'ACTIVE',
      priority: 1,
      system: true,
    },
  ],
};

export const policies = [twoFactors, legacyVpn, defaultPolicy];

export const noop = () => {};

/**
 * The gap between cards, the token `PoliciesListPanel` stacks its cards on.
 * Written here rather than guessed, so the frame's rhythm moves when the
 * panel's does.
 */
export const CARD_STACK = 'flex flex-col gap-(--sp-rung)';
