/**
 * @module sidepanel/activity/digest/attention
 * @description What makes a fact worth a look, and in what order a view shows those facts
 * first.
 *
 * @remarks
 * - Each reason is a logged fact (a failure, Okta's own verdict, ThreatInsight's flag), never
 *   an inference about intent.
 *
 * @see docs/activity.md
 */

/** Why a fact is worth a look. */
export type Attention =
  /** Okta ThreatInsight marked the request. */
  | 'threat'
  /** The account was locked. */
  | 'locked'
  /** An app or sign-on policy refused access. */
  | 'denied'
  /** A sign-in or factor failed. */
  | 'failed'
  /** The person rejected an Okta Verify push. */
  | 'push-rejected'
  /** Okta rated the sign-in HIGH risk. */
  | 'risk-high'
  /** Okta judged the device new for this person. */
  | 'new-device'
  /** Okta judged the place new for this person. */
  | 'new-place'
  /** Okta judged the IP address new for this person. */
  | 'new-ip'
  /** A background check differed from the client's usual checks. */
  | 'background-differs'
  /** An admin role was granted. */
  | 'role-granted'
  /** Factors were reset or removed. */
  | 'factors-reset'
  /** A change Okta attempted did not succeed. */
  | 'change-failed';

/** Most urgent first. */
export const ATTENTION_ORDER: readonly Attention[] = [
  'threat',
  'locked',
  'denied',
  'failed',
  'push-rejected',
  'risk-high',
  'role-granted',
  'factors-reset',
  'new-device',
  'new-place',
  'new-ip',
  'background-differs',
  'change-failed',
];

/** Each reason in words, for a badge or a "Needs a look" line. */
export const ATTENTION_LABELS: Record<Attention, string> = {
  threat: 'ThreatInsight flagged',
  locked: 'Locked out',
  denied: 'Denied',
  failed: 'Failed',
  'push-rejected': 'Push rejected',
  'risk-high': 'High risk (Okta)',
  'role-granted': 'Admin role granted',
  'factors-reset': 'Factors reset',
  'new-device': 'New device',
  'new-place': 'New place',
  'new-ip': 'New IP',
  'background-differs': 'Differs from usual',
  'change-failed': 'Did not succeed',
};

/**
 * Sort reasons most urgent first and drop repeats.
 *
 * @param reasons - Reasons in any order.
 */
export function orderAttention(reasons: Iterable<Attention>): Attention[] {
  return [...new Set(reasons)].sort(
    (a, b) => ATTENTION_ORDER.indexOf(a) - ATTENTION_ORDER.indexOf(b),
  );
}
