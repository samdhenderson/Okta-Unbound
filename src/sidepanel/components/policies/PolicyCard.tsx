/**
 * @module sidepanel/components/policies/PolicyCard
 * @description One app authentication policy as a list row: a click opens the policy's rung,
 * where its rules are read.
 *
 * @remarks
 * - A row in an entity list has one action, and it opens: no disclosure, no chevron. The
 *   policy's rules are the rung's body ({@link PolicyDetailView}).
 * - The card renders only validated scalar fields, as text through React's escaping. Policy
 *   names and descriptions are end-user-controlled.
 * - The row opens through a shared `StretchedButton` overlay, whose short label reads the
 *   policy's name from `aria-describedby`.
 * - Ticking is the row's own: it passes `selection` and `ListRow` draws the mark, so in the
 *   list's Select mode a tap anywhere ticks instead of opening. No `onToggleSelect` means no
 *   mark.
 *
 * @see docs/component-primitives.md
 */
import React, { memo, useId } from 'react';
import { ListRow, StretchedButton } from '../shared';
import type { OktaPolicyListItem } from '../../../shared/schemas/okta';
import { policyStatusClasses, policyStatusLabel } from './policyStatus';

interface PolicyCardProps {
  /** The validated policy to display. */
  policy: OktaPolicyListItem;
  /** Open the policy's rung, called with its id. */
  onOpen: (policyId: string) => void;
  /** Whether this policy sits in the selection basket. */
  selected?: boolean;
  /**
   * Tick or untick this policy, called with its id. Omitted means no mark is rendered at all.
   */
  onToggleSelect?: (policyId: string) => void;
}

/**
 * Renders one auth policy as a row that opens its rung.
 *
 * `memo` uses the default shallow compare: `policy` objects come from
 * `PoliciesListPanel`'s list with stable per-id identity.
 */
const PolicyCard: React.FC<PolicyCardProps> = memo(
  ({ policy, onOpen, selected = false, onToggleSelect }) => {
    const nameId = useId();
    const name = policy.name ?? policy.id;
    const status = policyStatusLabel(policy.status);

    return (
      <ListRow
        density="card"
        state={selected ? 'selected' : 'default'}
        testId={`policy-${policy.id}`}
        selection={
          onToggleSelect
            ? {
                checked: selected,
                onToggle: () => onToggleSelect(policy.id),
                label: `Select ${name}`,
              }
            : undefined
        }
      >
        {/*
          `relative` is the `StretchedButton` contract: the overlay stretches to its
          nearest positioned ancestor, which must be exactly the clickable region.
        */}
        <div className="relative flex items-start justify-between gap-4">
          <StretchedButton
            label="Open policy"
            describedBy={nameId}
            onClick={() => onOpen(policy.id)}
          />
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-(--sp-inline)">
              <h3 id={nameId} className="text-sm font-semibold text-neutral-900">
                {name}
              </h3>
              {status && (
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${policyStatusClasses(policy.status)}`}
                >
                  {status}
                </span>
              )}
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
              <p
                className="line-clamp-2 break-words text-xs text-neutral-600"
                title={policy.description}
              >
                {policy.description}
              </p>
            )}
          </div>
        </div>
      </ListRow>
    );
  },
);

PolicyCard.displayName = 'PolicyCard';

export default PolicyCard;
