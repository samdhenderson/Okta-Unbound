/**
 * @module sidepanel/components/users/GroupMembershipRow
 * @description One row of the Groups pane: what the group is, one verdict, one
 * source line — and everything else behind the disclosure.
 *
 * The collapsed row says exactly two things — {@link membershipVerdict}'s badge
 * and `membershipSourceLine`'s sentence. The evidence, the caveat, the proof
 * action and the deep link live inside the disclosure, closed by default because
 * this list is as long as the user has groups.
 *
 * `.disclose` animates `grid-template-rows` with no JS measurement and holds the
 * panel `inert` while collapsed, so nothing inside it is tabbable, announced or
 * clickable until it is open — which is what keeps the proof action off a row
 * nobody has opened.
 *
 * Group names, rule names and condition text are untrusted Okta data: rendered as
 * escaped React text, never logged, and parsed by the shared rule parser only.
 *
 * The selection checkbox uses {@link module:sidepanel/components/shared/revealOnHover}
 * — hidden at rest, revealed on hover or `:focus-within`, drawn unconditionally
 * while ticked. No `onToggleSelect`, no checkbox.
 */
import React, { useId } from 'react';
import {
  Badge,
  Checkbox,
  IconButton,
  ListRow,
  OpenInOktaLink,
  REVEAL_ON_HOVER,
  type GroupNameResolver,
} from '../shared';
import Icon from '../shared/Icon';
import MembershipRuleEvidence from './MembershipRuleEvidence';
import MembershipProofAction, { type MembershipProofOutcome } from './GroupMembershipsListProof';
import { membershipVerdict } from './membershipVerdict';
import { membershipSourceLine } from '../../../shared/membership/sourceLine';
import type { RuleGroupContext } from '../../../shared/ruleEvaluator';
import type { GroupMembership, OktaUser } from '../../../shared/types';

/** Props for {@link GroupMembershipRow}. */
export interface GroupMembershipRowProps {
  /** The membership this row is about, as the classifier produced it. */
  membership: GroupMembership;
  /**
   * The user the membership belongs to. Supplied, each attributed rule's condition
   * is explained clause by clause against them; omitted, the raw condition shows.
   */
  user?: OktaUser;
  /**
   * The same user's **complete** group list, built once by the pane and passed
   * through unchanged, so an explained condition's `isMemberOf*` clauses resolve.
   * The row never derives it: a context built from one membership would report
   * every other group the user is in as a clause they failed.
   */
  groupContext?: RuleGroupContext;
  /**
   * Names the group ids {@link groupContext} cannot — the ones this user is not
   * in. Built once by the pane; the row fetches nothing.
   */
  resolveGroupName?: GroupNameResolver;
  /** Whether this group is the one being browsed elsewhere in the panel. */
  isCurrentGroup: boolean;
  /** Whether the disclosure is open. Owned by the pane, so filtering cannot close a row. */
  expanded: boolean;
  /** Toggles this row's disclosure. */
  onToggle: (groupId: string) => void;
  /** Okta origin used to build the admin-console deep link; the link hides when absent. */
  oktaOrigin?: string | null;
  /** Plays the one-shot success flash for a group that was just added this session. */
  flash?: boolean;
  /**
   * Applications this group grants, when the caller knows them. **Absent is not
   * empty** — the line is omitted rather than claiming the group grants nothing.
   */
  appNames?: string[];
  /** Whether the surface can prove a membership at all (a resolver was supplied). */
  proofEnabled: boolean;
  /** Where this row's proof request has got to, or `undefined` before anyone asked. */
  proofOutcome?: MembershipProofOutcome;
  /** Asks Okta about this one membership — one API call, from a click only. */
  onProve: (membership: GroupMembership) => void;
  /**
   * Whether this group sits in the selection basket. A ticked row paints
   * `ListRow state="selected"` and keeps its checkbox visible at rest.
   */
  selected?: boolean;
  /**
   * Tick or untick this group, called with its id. **Omitted means no checkbox
   * is rendered at all** — a pane that assembles no cohort draws no control for
   * one, never a disabled one.
   */
  onToggleSelect?: (groupId: string) => void;
}

/**
 * One membership row: name, verdict, source line, and a disclosure holding the
 * evidence.
 */
const GroupMembershipRow: React.FC<GroupMembershipRowProps> = ({
  membership,
  user,
  groupContext,
  resolveGroupName,
  isCurrentGroup,
  expanded,
  onToggle,
  oktaOrigin,
  flash = false,
  appNames,
  proofEnabled,
  proofOutcome,
  onProve,
  selected = false,
  onToggleSelect,
}) => {
  const { group, rules } = membership;
  const line = membershipSourceLine(membership);
  const verdict = membershipVerdict(membership);
  // `useId`, not the group id: a DOM id built from untrusted Okta data is a
  // hazard, and React already hands out a unique one.
  const disclosureId = useId();
  const groupName = group.profile.name;

  return (
    <ListRow
      density="compact"
      state={isCurrentGroup ? 'highlighted' : selected ? 'selected' : 'default'}
      flash={flash}
      // The marker `REVEAL_ON_HOVER`'s `group-hover/row` / `group-focus-within/row`
      // variants are scoped to. Without it the checkbox would never fade in.
      className="group/row"
      dataAttributes={{ 'data-group-id': group.id }}
      body={
        /* `.disclose` animates `grid-template-rows` 0fr→1fr, so the panel
           collapses with no JS measurement and stays mounted, held out of the tab
           order by `inert` — which is what keeps the proof action off a closed row. */
        <div
          id={disclosureId}
          className="disclose"
          data-open={expanded}
          inert={!expanded || undefined}
        >
          <div>
            <div className="space-y-(--sp-rung) border-t border-neutral-200 px-(--sp-row-x) pb-3 pt-2">
              {/* 1. The caveat in full. */}
              <p className="text-xs text-pretty text-neutral-600">{line.description}</p>

              {/* 2. The evidence: one card per attributed rule. */}
              {rules.map((rule) => (
                <MembershipRuleEvidence
                  key={rule.id}
                  rule={rule}
                  user={user}
                  groupContext={groupContext}
                  resolveGroupName={resolveGroupName}
                />
              ))}

              {/* 3. The link across to the Apps pane, only when the caller knows
                  the answer — this row never fetches it. */}
              {appNames && appNames.length > 0 && (
                <p className="text-xs text-neutral-600">
                  <span className="font-medium text-neutral-700">Also grants:</span>{' '}
                  {appNames.join(', ')}
                </p>
              )}

              {/* 4. The way out of the deduction: one explicit call, below the
                  evidence, so the row reads "here is what we worked out — and
                  here is what Okta says". */}
              {proofEnabled && (
                <MembershipProofAction
                  membership={membership}
                  outcome={proofOutcome}
                  onProve={onProve}
                />
              )}

              {/* 5. Okta's own page for the group. */}
              <OpenInOktaLink oktaOrigin={oktaOrigin} target={{ type: 'group', id: group.id }} />
            </div>
          </div>
        </div>
      }
    >
      <div className="flex items-center gap-(--sp-inline)">
        {/*
          Hidden at rest and revealed on hover or keyboard focus — except while
          ticked, when it stays drawn unconditionally, or a pick would vanish out
          from under the reader as they scrolled.
        */}
        {onToggleSelect && (
          <div className={`flex items-center ${selected ? '' : REVEAL_ON_HOVER}`}>
            <Checkbox
              checked={selected}
              onChange={() => onToggleSelect(group.id)}
              aria-label={`Select ${groupName}`}
            />
          </div>
        )}
        <div className="min-w-0 flex-1">
          {/*
            Name, then verdict, then "On page" — the order `GroupListItem` and
            `BlastRadiusGroupRow` use. `flex-wrap` because at the 360px floor a
            long name plus two `shrink-0` badges do not fit one line; the `<h4>`
            keeps `truncate` so a single unbroken token still clips. `title` is
            the untruncated name for the visual reader, omitted when empty.
          */}
          <div className="flex min-w-0 flex-wrap items-center gap-(--sp-inline)">
            <h4
              className="truncate text-sm font-semibold text-neutral-900"
              title={groupName || undefined}
            >
              {groupName}
            </h4>
            <Badge variant={verdict.variant} title={verdict.title} className="shrink-0">
              {verdict.label}
            </Badge>
            {isCurrentGroup && (
              <Badge variant="primary" className="shrink-0">
                On page
              </Badge>
            )}
          </div>

          {/* The caption stays its own node so it is findable as a phrase and a
              label expecting a value is not glued to what follows it. */}
          <p className="mt-0.5 truncate text-xs text-neutral-600">
            <span>{line.caption}</span>
            {line.detail && <span> {line.detail}</span>}
          </p>
        </div>

        <IconButton
          label={`${expanded ? 'Hide' : 'Show'} how ${groupName} was granted`}
          variant="ghost"
          size="sm"
          expanded={expanded}
          controls={disclosureId}
          className="shrink-0"
          onClick={() => onToggle(group.id)}
        >
          <Icon
            type="chevron-right"
            size="sm"
            className={`transition-transform duration-(--dur-quick) ${expanded ? 'rotate-90' : ''}`}
          />
        </IconButton>
      </div>
    </ListRow>
  );
};

export default GroupMembershipRow;
