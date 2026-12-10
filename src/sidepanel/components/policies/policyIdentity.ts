/**
 * @module sidepanel/components/policies/policyIdentity
 * @description Turns an app authentication policy into the header's identity descriptor,
 * beside `groupIdentity`, `userIdentity` and `ruleIdentity`.
 *
 * @remarks
 * - A validated `OktaPolicyListItem` in, plain data out: no JSX and no `oktaOrigin`. The
 *   status word, the kind and the omissions are testable without rendering.
 * - Every field the list row carries is lenient at the boundary. Each fact is omitted
 *   when Okta did not report it, never shown as a stand-in (`docs/claims.md`).
 * - There is no `link`. {@link shared/utils/oktaUrl.OktaAdminTarget} has no policy route,
 *   and a link the builder cannot build correctly is not built.
 *
 * @see docs/claims.md
 */
import {
  extractAccessPolicyKind,
  type AccessPolicyKind,
  type OktaPolicyListItem,
} from '../../../shared/schemas/okta';
import type { EntityIdentityDescriptor } from '../shared/identityDescriptor';
import { policyStatusMark } from './policyStatus';

/** How each kind of `ACCESS_POLICY` reads. */
const KIND_WORDS: Record<AccessPolicyKind, string> = {
  app: 'App sign-in',
  accountManagement: 'Account management',
};

/**
 * Build the header identity descriptor for an app authentication policy.
 *
 * The lead is the status, then the kind, the priority and whether Okta keeps the policy. A
 * policy states no counts; its timestamps are the About section's.
 *
 * @param policy - The validated policy.
 * @returns The descriptor the Auth Policies tab hands `PageHeader`.
 */
export function policyIdentity(policy: OktaPolicyListItem): EntityIdentityDescriptor {
  const status = policyStatusMark(policy.status);
  const kind = extractAccessPolicyKind(policy._embedded);
  const traits: string[] = [];
  if (kind) traits.push(KIND_WORDS[kind]);
  if (typeof policy.priority === 'number') traits.push(`Priority ${policy.priority}`);
  if (policy.system === true) traits.push('System policy');

  return {
    key: policy.id,
    name: policy.name ?? policy.id,
    id: policy.id,
    summary: {
      lead: { mark: status ? { tone: status.variant, text: status.text } : undefined, traits },
      counts: [],
    },
  };
}
