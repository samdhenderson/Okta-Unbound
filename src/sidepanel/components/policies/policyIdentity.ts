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
import type { EntityIdentityDescriptor, IdentityRow } from '../shared/identityDescriptor';
import { formatDateShort, getRelativeTime } from '../../../shared/utils/dateFormat';
import { policyStatusMark } from './policyStatus';

/** How each kind of `ACCESS_POLICY` reads. */
const KIND_WORDS: Record<AccessPolicyKind, string> = {
  app: 'App sign-in',
  accountManagement: 'Account management',
};

/**
 * Build the header identity descriptor for an app authentication policy.
 *
 * Rows are identity (status, kind, id), then evaluation (priority, system), then
 * timestamps.
 *
 * @param policy - The validated policy.
 * @returns The descriptor the Auth Policies tab hands `PageHeader`.
 */
export function policyIdentity(policy: OktaPolicyListItem): EntityIdentityDescriptor {
  const identity: IdentityRow = [];
  const status = policyStatusMark(policy.status);
  if (status) {
    identity.push({ kind: 'status', label: 'Status', variant: status.variant, text: status.text });
  }
  const kind = extractAccessPolicyKind(policy._embedded);
  if (kind) identity.push({ kind: 'text', label: 'Kind', text: KIND_WORDS[kind] });
  identity.push({ kind: 'id', value: policy.id, copyLabel: 'Copy policy id' });

  const evaluation: IdentityRow = [];
  if (typeof policy.priority === 'number') {
    evaluation.push({
      kind: 'text',
      label: 'Priority',
      text: String(policy.priority),
    });
  }
  if (policy.system === true) {
    evaluation.push({
      kind: 'text',
      label: 'Origin',
      text: 'System',
      title: 'Okta created this policy and keeps it.',
    });
  }

  const timestamps: IdentityRow = [];
  if (policy.created) {
    timestamps.push({ kind: 'text', label: 'Created', text: formatDateShort(policy.created) });
  }
  if (policy.lastUpdated) {
    timestamps.push({
      kind: 'text',
      label: 'Updated',
      text: getRelativeTime(policy.lastUpdated) ?? formatDateShort(policy.lastUpdated),
    });
  }

  return {
    key: policy.id,
    name: policy.name ?? policy.id,
    rows: [identity, evaluation, timestamps],
  };
}
