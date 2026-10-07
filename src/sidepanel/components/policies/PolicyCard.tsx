/**
 * @module sidepanel/components/policies/PolicyCard
 * @description Expandable, read-only card for a single app authentication policy.
 *
 * Expanding lazily fetches the policy's rules through {@link useEntityQuery}
 * keyed `cacheKeys.policyRules(id)`, so a re-expansion or a re-mount after a tab
 * switch is served from the session cache. The card renders no mutation
 * affordance, and only validated scalar fields, as text through React's
 * escaping — policy names and descriptions are end-user-controlled.
 *
 * The header toggles on click via a shared `StretchedButton` overlay; the
 * trailing `IconButton` stays as the visible signal that the row expands. Only
 * the `IconButton` carries `aria-expanded`/`aria-controls` and names the policy,
 * while the overlay's shorter label reads the name from `aria-describedby`, so a
 * screen reader never hears the same string twice.
 *
 * The selection checkbox needs that overlay's escape hatch too (`relative z-10`),
 * or it sits under it and cannot be clicked — the same treatment
 * `groups/GroupListItem` uses. It is revealed on hover or `:focus-within` and
 * drawn unconditionally while ticked; no `onToggleSelect` means no checkbox.
 */
import React, { memo, useCallback, useId, useState } from 'react';
import { Checkbox, CopyableId, Eyebrow, IconButton, ListRow, StretchedButton } from '../shared';
import Icon from '../shared/Icon';
import PolicyRulesList from './PolicyRulesList';
import { useCustomExpressionSchema } from './customExpressionSchema';
import { cacheKeys } from '../../cache/keys';
import { useEntityQuery } from '../../cache/useEntityQuery';
import { REVEAL_ON_HOVER } from '../shared/revealOnHover';
import {
  extractAccessPolicyKind,
  extractPolicyRuleCustomExpression,
  type OktaPolicyListItem,
  type OktaPolicyRule,
} from '../../../shared/schemas/okta';
import { policyStatusClasses, policyStatusLabel } from './policyStatus';

interface PolicyCardProps {
  /** The validated policy to display. */
  policy: OktaPolicyListItem;
  /** Fetches a policy's rules (the tab passes `api.getPolicyRules`). */
  loadRules: (policyId: string) => Promise<OktaPolicyRule[]>;
  /**
   * Whether this policy sits in the selection basket. A ticked card paints
   * `ListRow state="selected"` and keeps its checkbox visible at rest.
   */
  selected?: boolean;
  /**
   * Tick or untick this policy, called with its id. Omitted means no checkbox is
   * rendered at all.
   */
  onToggleSelect?: (policyId: string) => void;
}

/**
 * Renders one auth policy as an expandable read-only card, lazily loading its
 * rules the first time it is expanded.
 *
 * `memo` uses the default shallow compare: `policy` objects come from
 * `PoliciesListPanel`'s list with stable per-id identity, so a hand-written
 * comparator would add no correctness and would drift as fields are added.
 */
const PolicyCard: React.FC<PolicyCardProps> = memo(
  ({ policy, loadRules, selected = false, onToggleSelect }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const rulesId = useId();
    const nameId = useId();

    const toggleExpanded = useCallback(() => setIsExpanded((prev) => !prev), []);

    // Only fetches once expanded; the cache keeps the result across collapse/expand
    // cycles and across unmounts within the panel session.
    const {
      data: rules,
      isLoading,
      error,
    } = useEntityQuery<OktaPolicyRule[]>(
      cacheKeys.policyRules(policy.id),
      () => loadRules(policy.id),
      { enabled: isExpanded },
    );

    // The profile schema is fetched only once an expanded policy shows a custom expression.
    const showsExpression =
      isExpanded &&
      (rules ?? []).some(
        (rule) => extractPolicyRuleCustomExpression(rule.conditions).kind === 'expression',
      );
    const expressionSchema = useCustomExpressionSchema(showsExpression);

    const name = policy.name ?? policy.id;

    return (
      <ListRow
        density="comfortable"
        state={selected ? 'selected' : 'default'}
        testId={`policy-${policy.id}`}
        /*
        The disclosure goes in `body` because the padding is not uniform: the
        header keeps the row's inset while the rules panel runs edge to edge.
        `.disclose` animates `grid-template-rows` 0fr→1fr, so the body stays
        mounted while closed, held out of the tab order by `inert`.
      */
        body={
          <div
            id={rulesId}
            className="disclose"
            data-open={isExpanded}
            data-testid="policy-rules-disclosure"
            inert={!isExpanded || undefined}
          >
            <div>
              {/*
                Side and bottom padding follow `--sp-card`. Spacing exception: `pt-3` and `space-y-3`
                stay fixed, so the body sits tight under its divider and the stack stays dense.
              */}
              <div className="space-y-3 border-t border-neutral-100 bg-neutral-50 px-(--sp-card) pb-(--sp-card) pt-3">
                <Eyebrow as="div">Rules</Eyebrow>
                <PolicyRulesList
                  rules={rules}
                  isLoading={isLoading}
                  error={error}
                  expressionSchema={expressionSchema}
                  policyKind={extractAccessPolicyKind(policy._embedded)}
                />
                {/*
                The label folds the id in (`EntityLink`'s `copyId` convention):
                several cards can be open at once and two policies can share a
                display name, so the name alone cannot tell the controls apart.
              */}
                <div className="flex min-w-0 items-center gap-1 border-t border-neutral-200 pt-2 text-xs text-neutral-600">
                  <span className="shrink-0 font-semibold">Policy ID:</span>
                  <CopyableId
                    value={policy.id}
                    label={`Copy policy id for ${policy.name || policy.id} (${policy.id})`}
                  />
                </div>
              </div>
            </div>
          </div>
        }
      >
        {/*
        `relative` is the `StretchedButton` contract: the overlay stretches to its
        nearest positioned ancestor, which must be exactly the clickable region —
        the header, not the whole card.
      */}
        <div className="group/row relative flex items-start justify-between gap-4">
          <StretchedButton
            // Shorter than the `IconButton`'s label on purpose — `describedBy`
            // supplies the policy name.
            label={isExpanded ? 'Hide rules' : 'Show rules'}
            describedBy={nameId}
            onClick={toggleExpanded}
          />
          {/*
          `relative z-10`: a sibling control must sit above the overlay in
          stacking order, or it becomes unclickable. Revealed on hover or
          keyboard focus, but drawn unconditionally while ticked, or a pick would
          vanish out from under the reader as they scrolled.
        */}
          {onToggleSelect && (
            <div
              className={`relative z-10 flex items-center pt-0.5 ${selected ? '' : REVEAL_ON_HOVER}`}
            >
              <Checkbox
                checked={selected}
                onChange={() => onToggleSelect(policy.id)}
                aria-label={`Select ${name}`}
              />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-(--sp-inline)">
              <h3 id={nameId} className="text-sm font-semibold text-neutral-900">
                {name}
              </h3>
              <span
                className={`rounded-md border px-2 py-0.5 text-xs font-medium ${policyStatusClasses(policy.status)}`}
              >
                {policyStatusLabel(policy.status)}
              </span>
              {policy.system && (
                <span className="rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-600">
                  System
                </span>
              )}
              {policy.priority != null && (
                <span className="rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 font-mono text-xs text-neutral-600">
                  Priority {policy.priority}
                </span>
              )}
            </div>
            {policy.description && (
              <p className="truncate text-xs text-neutral-600">{policy.description}</p>
            )}
          </div>
          <IconButton
            // Names its policy. Two policies sharing a display name is `D-107`'s
            // problem: appending the id unconditionally would make every row
            // announce an opaque string to fix a collision that usually is not there.
            label={isExpanded ? `Hide rules for ${name}` : `Show rules for ${name}`}
            variant="ghost"
            size="md"
            expanded={isExpanded}
            controls={rulesId}
            // `relative z-10`: a sibling control must sit above the overlay in
            // stacking order, or it becomes unclickable.
            className="relative z-10 shrink-0"
            onClick={toggleExpanded}
          >
            <Icon
              type="chevron-right"
              size="sm"
              className={`transition-transform duration-(--dur-instant) ${isExpanded ? 'rotate-90' : ''}`}
            />
          </IconButton>
        </div>
      </ListRow>
    );
  },
);

PolicyCard.displayName = 'PolicyCard';

export default PolicyCard;
