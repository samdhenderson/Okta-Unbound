/**
 * @module sidepanel/components/members/MemberRow
 * @description Single member row: name, email, login, last sign-in, status badge, MFA factor tags, and a disclosure explaining the member.
 *
 * Memoized (large lists). The card is shared `ListRow` at `compact` density.
 *
 * The row is **not** a link: a disclosure chevron or a remove control inside an
 * anchor is axe's `nested-interactive`, so the Admin Console deep link lives
 * inside the disclosure, as it does on `users/GroupMembershipRow` and
 * `users/UserAppRow`.
 *
 * The disclosure composes `users/` components rather than growing a second
 * vocabulary for the same four facts (source line, attributed rules, clause
 * ledger, "Ask Okta"). **No `groupContext` is passed:** this surface holds one
 * group's roster, not each member's group list, so `isMemberOf*` clauses
 * correctly report as undetermined instead of as failures.
 *
 * `expanded` is owned by the **list**, not the row, so re-filtering under the
 * reader does not close an open row.
 *
 * Because the row is not its own click target, it can legally hold a checkbox.
 * It passes `ListRow` a `selection` and the shared row draws the mark — shown
 * in the list's Select mode and whenever the member is ticked; its accessible
 * name carries the member's name. No `onToggleSelect` means no mark, the same
 * rule `onRemove` follows.
 *
 * **In Select mode the per-row remove is omitted** and comes back on Done: the
 * selection bar is how a ticked set is acted on, and a trash can beside the tick
 * is a second way to do the one irreversible thing with one finger-slip. The row
 * reads the mode from its list's scope (`shared/selectMode`), so no prop carries it.
 *
 * The login line renders only when it differs from the email above it; most orgs
 * provision `login === email`, and the email line already carries the value.
 *
 * The sign-in caption reads "Last login 3 months ago", or "Never signed in" when
 * Okta returned `lastLogin: null`. When the field did not arrive at all the
 * caption is omitted — absent is not zero. The disclosure's Lifecycle block uses
 * `users/profileAttributes`' `lifecycleAttributes` (via `memberFacts`), so its labels and order
 * match the user page.
 */
import React, { useId } from 'react';
import type { GroupMembership, OktaUser, MemberMfaResult } from '../../../shared/types';
import { Badge, IconButton, ListRow, OpenInOktaLink, userStatusVariant } from '../shared';
import Icon from '../shared/Icon';
import { useSelectModeScope } from '../shared/selectMode';
import MembershipRuleEvidence from '../users/MembershipRuleEvidence';
import MembershipProofAction, {
  type MembershipProofOutcome,
} from '../users/GroupMembershipsListProof';
import { membershipVerdict } from '../users/membershipVerdict';
import { membershipSourceLine } from '../../../shared/membership/sourceLine';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import { lastLoginCaption } from './lastLoginFilter';
import MemberFactList from './MemberFactList';
import { browseableAttributes, lifecycleFacts } from './memberFacts';

/** Props for {@link MemberRow}. */
interface MemberRowProps {
  /** The member to render. */
  user: OktaUser;
  /** This member's MFA scan result, if available. */
  mfa?: MemberMfaResult;
  /** True once an MFA scan has completed, so we can show "No MFA" for 0-factor users. */
  mfaScanned?: boolean;
  /** Okta org origin; when set, the disclosure offers an Admin Console deep link. */
  oktaOrigin?: string | null;
  /** Whether this row's disclosure is open. Owned by the list — see the module docs. */
  expanded: boolean;
  /** Called with this member's id when the disclosure control is pressed. */
  onToggle: (userId: string) => void;
  /**
   * Whether this member sits in the selection basket. A ticked row paints
   * `ListRow state="selected"` and keeps its selection mark visible at rest.
   */
  selected?: boolean;
  /**
   * Tick or untick this member, called with their id. Omitted means no checkbox,
   * exactly as {@link MemberRowProps.onRemove} works.
   */
  onToggleSelect?: (userId: string) => void;
  /**
   * Request removal of this member from the group. **Omitted means the control is
   * not rendered at all**, never `disabled`. Surfaces where a membership write
   * would be rejected (`APP_GROUP`, `BUILT_IN`) leave it out and explain why once,
   * above the list.
   */
  onRemove?: (user: OktaUser) => void;
  /**
   * Why this member is in the group, as the classifier produced it. Absent ⇒ the
   * disclosure carries the profile and the deep link only — the row says nothing
   * about source rather than guessing at one.
   */
  membership?: GroupMembership;
  /** Whether the surface can prove a membership at all (a resolver was supplied). */
  proofEnabled?: boolean;
  /** Where this row's proof request has got to, or `undefined` before anyone asked. */
  proofOutcome?: MembershipProofOutcome;
  /**
   * Asks Okta about this one membership — one API call, from a click only. Called
   * with this member's id as the row key: a `GroupMembership` describes a group,
   * not the person it was granted to, and every row here shares one group.
   */
  onProve?: (membership: GroupMembership, rowKey: string) => void;
}

/** Renders one member card with its disclosure. */
const MemberRow: React.FC<MemberRowProps> = ({
  user,
  mfa,
  mfaScanned,
  oktaOrigin,
  expanded,
  onToggle,
  selected = false,
  onToggleSelect,
  onRemove,
  membership,
  proofEnabled = false,
  proofOutcome,
  onProve,
}) => {
  // The shared helper, not a local `first + last || login`: the remove control's
  // accessible name must be the same string the header shows.
  const fullName = userDisplayName(user);

  // Omitted, not disabled, while a tap ticks the row: see the module doc.
  const selecting = useSelectModeScope().active && onToggleSelect !== undefined;

  // `useId`, never the user id: an Okta id is untrusted data and does not belong
  // in a DOM id (the same reasoning as `users/GroupMembershipRow`).
  const disclosureId = useId();
  const attributes = browseableAttributes(user);
  const lifecycle = lifecycleFacts(user);
  const signIn = lastLoginCaption(user);
  const line = membership ? membershipSourceLine(membership) : null;
  const verdict = membership ? membershipVerdict(membership) : null;
  // An exact-string compare, so any real difference (case, a suffix) shows both.
  const loginDiffersFromEmail = user.profile.login !== user.profile.email;

  return (
    <ListRow
      density="compact"
      state={selected ? 'selected' : 'default'}
      selection={
        onToggleSelect
          ? {
              checked: selected,
              onToggle: () => onToggleSelect(user.id),
              label: `Select ${fullName}`,
            }
          : undefined
      }
      headerClassName="flex items-start gap-(--sp-field)"
      dataAttributes={{ 'data-user-id': user.id }}
      body={
        /* `.disclose` animates `grid-template-rows` between 0fr and 1fr, so the
             body collapses to zero height with no JS measurement and stays mounted
             while closed — held out of the tab order and the accessible tree by
             `inert` rather than unmounted. */
        <div
          id={disclosureId}
          className="disclose"
          data-open={expanded}
          inert={!expanded || undefined}
        >
          <div>
            <div className="space-y-3 border-t border-neutral-200 px-(--sp-row-x) pb-3 pt-2">
              {/* 1. The caveat in full — the header line only had room for its first clause. */}
              {line && <p className="text-xs text-pretty text-neutral-600">{line.description}</p>}

              {/* 2. The evidence: one card per attributed rule, its condition
                     evaluated against *this* member. */}
              {membership?.rules.map((rule) => (
                <MembershipRuleEvidence key={rule.id} rule={rule} user={user} />
              ))}

              <MemberFactList title="Profile" facts={attributes} />
              <MemberFactList title="Lifecycle" facts={lifecycle} />

              {/*
                3. The way out of a deduction. Offered only where the roster's
                `expand=group-rules` embed left the answer unknown — never to
                re-learn a fact already in hand.
              */}
              {membership && onProve && proofEnabled && !membership.provenance && (
                <MembershipProofAction
                  membership={membership}
                  outcome={proofOutcome}
                  onProve={(target) => onProve(target, user.id)}
                />
              )}

              <OpenInOktaLink oktaOrigin={oktaOrigin} target={{ type: 'user', id: user.id }} />
            </div>
          </div>
        </div>
      }
    >
      <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-neutral-900">{fullName}</div>
          <div className="truncate text-xs text-neutral-600">{user.profile.email}</div>
          {loginDiffersFromEmail && (
            <div className="truncate font-mono text-xs text-neutral-500">{user.profile.login}</div>
          )}
          {/* The caption stays its own node so it is findable as a phrase and a
              label expecting a value is not glued to the names that follow it. */}
          {line && (
            <p className="mt-0.5 truncate text-xs text-neutral-600">
              <span>{line.caption}</span>
              {line.detail && <span> {line.detail}</span>}
            </p>
          )}
          {signIn && <p className="mt-0.5 truncate text-xs text-neutral-500">{signIn}</p>}
          {mfaScanned && (
            <div className="mt-1.5 flex flex-wrap gap-(--sp-inline)">
              {mfa && mfa.factorLabels.length > 0 ? (
                mfa.factorLabels.map((label) => (
                  <Badge key={label} variant="info">
                    {label}
                  </Badge>
                ))
              ) : (
                <Badge variant="danger">No MFA</Badge>
              )}
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-(--sp-inline)">
          {/* `flex-wrap`: at the 360px floor the verdict and status do not fit
              one line beside a long name, and wrapping beats squeezing it. */}
          {verdict && (
            <Badge variant={verdict.variant} title={verdict.title}>
              {verdict.label}
            </Badge>
          )}
          <Badge variant={userStatusVariant(user.status)}>{user.status}</Badge>
          {onRemove && !selecting && (
            /* In the header beside the chevron, not inside the disclosure: a
               destructive verb should not need a row expanded to be found. */
            <IconButton
              label={`Remove ${fullName} from this group`}
              variant="danger"
              size="sm"
              onClick={() => onRemove(user)}
            >
              <Icon type="trash" size="sm" />
            </IconButton>
          )}
          <IconButton
            label={`${expanded ? 'Hide' : 'Show'} details for ${fullName}`}
            variant="ghost"
            size="sm"
            expanded={expanded}
            controls={disclosureId}
            onClick={() => onToggle(user.id)}
          >
            <Icon
              type="chevron-right"
              size="sm"
              className={`transition-transform duration-(--dur-quick) ${expanded ? 'rotate-90' : ''}`}
            />
          </IconButton>
        </div>
      </div>
    </ListRow>
  );
};

export default React.memo(MemberRow);
