/**
 * @module sidepanel/components/users/GroupMembershipsListProof
 * @description The per-row "Ask Okta" affordance on the user-detail memberships list: one
 * explicit request that converts one deduced classification into Okta's own answer.
 *
 * @remarks
 * - It lives inside the row's disclosure, never on a collapsed row, so the cost is offered to a
 *   reader who has already opened the row they care about.
 * - Everything else on that surface is a client-side deduction, because
 *   `GET /api/v1/users/{id}/groups` carries no attribution embed. This is the UI for
 *   `GET /api/v1/groups/{groupId}/users/{userId}/group-rules`.
 * - The read is one call per membership. The button asks for one row, and
 *   {@link MembershipProofs.proveAll} asks for the rows the caller passes, at most once each per
 *   hook instance.
 * - The three outcomes stay three. Okta naming rules and Okta naming none are both answers. Okta
 *   saying nothing (absent embed, malformed body, failed request) renders as no answer at all,
 *   leaving the classifier's line standing, because counting it as "none named" would
 *   manufacture "added directly" out of a failure.
 */
import React, { useCallback, useRef, useState } from 'react';
import { Button } from '../shared';
import Icon from '../shared/Icon';
import { membershipSourceLine, sourceLineLabel } from '../../../shared/membership/sourceLine';
import { withMembershipProvenance } from '../../../shared/membership/provenance';
import type { MemberRuleAttribution } from '../../../shared/membership/memberRuleAttribution';
import type { GroupMembership } from '../../../shared/types';

/**
 * What has happened to one row's proof request. `unanswered` is one state and not
 * two: a failed request and one Okta answered with nothing are both no answer.
 */
export type MembershipProofOutcome =
  | { status: 'pending' }
  | { status: 'proven'; membership: GroupMembership }
  | { status: 'unanswered' };

/** What {@link useMembershipProofs} hands back to the list. */
export interface MembershipProofs {
  /** The outcome for one row, or `undefined` when it was never asked about. */
  outcomeFor: (rowKey: string) => MembershipProofOutcome | undefined;
  /**
   * Ask Okta about one membership. A row already in flight is not re-sent.
   * `rowKey` identifies the row the answer belongs to, defaulting to the group.
   */
  prove: (membership: GroupMembership, rowKey?: string) => void;
  /**
   * Ask Okta about every membership the panel could not settle itself: the
   * backstop rung of the certainty ladder. Safe to call on every render with the
   * same list: a row is asked about **at most once per hook instance**, whatever
   * the answer was. Pass only rows that are genuinely unsettled; this rung costs a
   * call per row.
   */
  proveAll: (memberships: readonly GroupMembership[]) => void;
  /** Whether the surface can prove anything at all (a resolver was supplied). */
  enabled: boolean;
}

/**
 * Per-row proof state for a list of memberships.
 *
 * **The row key is the caller's**, because the two surfaces vary along opposite
 * axes. A memberships list holds one user's many groups, so the group identifies
 * the row. A group's roster holds one group's many users, where every row carries
 * the same group id, so it passes the member's id instead. A `GroupMembership`
 * does not name the member it belongs to, which is why the key is an argument.
 *
 * @param onProve - Asks Okta about one membership, resolving to its three-state
 * answer. Receives the row key alongside it, since a roster's resolver needs the
 * member and the membership cannot supply one. Omitted, the feature is off.
 */
export function useMembershipProofs(
  onProve?: (membership: GroupMembership, rowKey: string) => Promise<MemberRuleAttribution>,
): MembershipProofs {
  const [outcomes, setOutcomes] = useState<Record<string, MembershipProofOutcome>>({});

  const prove = useCallback(
    (membership: GroupMembership, key?: string) => {
      if (!onProve) return;
      const rowKey = key ?? membership.group.id;

      setOutcomes((current) => {
        if (current[rowKey]?.status === 'pending') return current;
        return { ...current, [rowKey]: { status: 'pending' } };
      });

      void onProve(membership, rowKey)
        // A rejected request is an absent answer, never a manual add.
        .catch((): MemberRuleAttribution => ({ state: 'unknown' }))
        .then((answer) => {
          const proven = withMembershipProvenance(membership, answer);
          setOutcomes((current) => ({
            ...current,
            [rowKey]: proven.provenance
              ? { status: 'proven', membership: proven }
              : { status: 'unanswered' },
          }));
        });
    },
    [onProve],
  );

  /**
   * Rows this instance has already sent, whatever came back. `outcomes` cannot
   * serve: `unanswered` is terminal and would otherwise be re-asked every render.
   */
  const asked = useRef<Set<string>>(new Set());

  const proveAll = useCallback(
    (memberships: readonly GroupMembership[]) => {
      if (!onProve) return;
      for (const membership of memberships) {
        const rowKey = membership.group.id;
        if (asked.current.has(rowKey)) continue;
        asked.current.add(rowKey);
        prove(membership, rowKey);
      }
    },
    [onProve, prove],
  );

  const outcomeFor = useCallback((rowKey: string) => outcomes[rowKey], [outcomes]);

  return { outcomeFor, prove, proveAll, enabled: Boolean(onProve) };
}

/** Props for {@link MembershipProofAction}. */
interface MembershipProofActionProps {
  /** The membership this row is about, as the classifier produced it. */
  membership: GroupMembership;
  /** Where this row has got to, or `undefined` before anyone asked. */
  outcome?: MembershipProofOutcome;
  /** Invoked to ask Okta about this membership. */
  onProve: (membership: GroupMembership) => void;
}

/**
 * The row's proof strip: the action before an answer, Okta's answer after one, and
 * an honest "no answer" when Okta said nothing. The proven line comes from
 * `membershipSourceLine`, reading the membership *with* its provenance attached,
 * so the fact and the deduction share one vocabulary.
 */
const MembershipProofAction: React.FC<MembershipProofActionProps> = ({
  membership,
  outcome,
  onProve,
}) => {
  if (outcome?.status === 'proven') {
    const line = membershipSourceLine(outcome.membership);
    const label = sourceLineLabel(line);
    return (
      <div
        className="mt-3 rounded-md border border-success-light bg-success-light p-(--sp-card)"
        title={`${label} — ${line.description}`}
      >
        <p className="flex items-center gap-2 text-xs font-medium text-success-text">
          <Icon type="check" size="xs" className="shrink-0" />
          {label}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-(--sp-inline)">
      <Button
        variant="secondary"
        size="sm"
        icon="shield"
        loading={outcome?.status === 'pending'}
        onClick={() => onProve(membership)}
        title="Ask Okta which rules manage this membership (one API call)"
      >
        Ask Okta
      </Button>
      {outcome?.status === 'unanswered' && (
        // Not an answer about the membership: the row above still stands.
        <span className="text-xs italic text-neutral-500">
          Okta did not answer for this membership — the classification above still stands as a
          deduction.
        </span>
      )}
    </div>
  );
};

export default MembershipProofAction;
