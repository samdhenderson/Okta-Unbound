/**
 * @module sidepanel/components/home/JumpResultRow
 * @description One row in the Home tab's jump-bar results. It names the destination on its
 * right edge, so pressing it is never a surprise.
 *
 * @remarks
 * - The results list mixes kinds (a group, the rules that feed it, the user you searched for).
 *   A row that does not say where it goes asks the reader to guess which tab they land on.
 * - A kind this build cannot reach does not render greyed out. It renders as an
 *   `OpenInOktaLink`, a working route to the same entity.
 * - Reachability is a per-build runtime question. The row upgrades itself when a handler is
 *   registered, with no change here.
 */
import React from 'react';
import ListRow from '../shared/ListRow';
import OpenInOktaLink from '../shared/OpenInOktaLink';
import Icon from '../shared/Icon';
import { destinationLabel, KIND_ICON, oktaAdminTargetFor } from './jumpDestinations';
import type { JumpResult } from '../../hooks/useJumpResolver';

/** Props for {@link JumpResultRow}. */
export interface JumpResultRowProps {
  /** The resolved entity to render. */
  result: JumpResult;
  /**
   * Open this entity on its owning tab. Omitted when the build cannot reach the
   * result's kind, which switches the row to its "Open in Okta" form.
   */
  onSelect?: (result: JumpResult) => void;
  /**
   * Org origin, for the Okta deep link used when `onSelect` is absent. Without
   * it an unreachable row renders its kind as plain text rather than a broken
   * control.
   */
  oktaOrigin?: string | null;
}

/**
 * Render one jump result.
 *
 * @example
 * ```tsx
 * <JumpResultRow result={{ kind: 'group', id: '00gFAKE…', name: 'Engineering' }}
 *                onSelect={open} />
 * ```
 */
const JumpResultRow: React.FC<JumpResultRowProps> = ({ result, onSelect, oktaOrigin }) => {
  const oktaTarget = oktaAdminTargetFor(result);

  const mark = onSelect ? (
    <span className="shrink-0 self-center text-xs font-medium text-neutral-600">
      {destinationLabel(result.kind)} ›
    </span>
  ) : oktaTarget ? (
    <OpenInOktaLink oktaOrigin={oktaOrigin} target={oktaTarget} size="sm" />
  ) : null;

  return (
    <ListRow
      as={onSelect ? 'button' : 'div'}
      density="card"
      onClick={onSelect ? () => onSelect(result) : undefined}
      ariaLabel={onSelect ? `${result.name} — open in ${destinationLabel(result.kind)}` : undefined}
    >
      <div className="flex items-start gap-3 min-w-0 w-full">
        <Icon
          type={KIND_ICON[result.kind]}
          size="sm"
          className="mt-0.5 shrink-0 text-neutral-500"
        />
        <div className="min-w-0 flex-1 text-left">
          <div className="line-clamp-2 break-words text-sm font-semibold text-neutral-900">
            {result.name}
          </div>
          {result.secondary && (
            <div className="truncate text-xs text-neutral-600" title={result.secondary}>
              {result.secondary}
            </div>
          )}
        </div>
        {mark}
      </div>
    </ListRow>
  );
};

export default JumpResultRow;
