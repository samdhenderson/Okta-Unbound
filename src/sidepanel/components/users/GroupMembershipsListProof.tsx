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
 *   hook instance, as one tracked operation.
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
   * call per row. Does nothing without a batch resolver.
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
 * @param onProveAll - Asks Okta about several memberships as one tracked
 * operation, resolving to an answer per group id. A group with no entry was not
 * asked. Omitted, `proveAll` does nothing.
 */
export function useMembershipProofs(
  onProve?: (membership: GroupMembership, rowKey: string) => Promise<MemberRuleAttribution>,
  onProveAll?: (
    memberships: readonly GroupMembership[],
  ) => Promise<ReadonlyMap<string, MemberRuleAttribution>>,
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
      if (!onProveAll) return;
      const fresh = memberships.filter((m) => !asked.current.has(m.group.id));
      if (fresh.length === 0) return;
      for (const membership of fresh) asked.current.add(membership.group.id);

      setOutcomes((current) => {
        const next = { ...current };
        for (const membership of fresh) next[membership.group.id] = { status: 'pending' };
        return next;
      });

      void onProveAll(fresh)
        // A rejected run answered for nobody.
        .catch((): ReadonlyMap<string, MemberRuleAttribution> => new Map())
        .then((answers) => {
          setOutcomes((current) => {
            const next = { ...current };
            for (const membership of fresh) {
              const rowKey = membership.group.id;
              const answer = answers.get(rowKey);
              if (!answer) {
                // Never asked (cancelled): back to not-asked, not left pending.
                if (next[rowKey]?.status === 'pending') delete next[rowKey];
                continue;
              }
              const proven = withMembershipProvenance(membership, answer);
              next[rowKey] = proven.provenance
                ? { status: 'proven', membership: proven }
                : { status: 'unanswered' };
            }
            return next;
          });
        });
    },
    [onProveAll],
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
