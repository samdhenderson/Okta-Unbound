/**
 * @module sidepanel/components/groups/detail/RuleLinkRow
 * @description One rule in a Group Detail rule list, optionally linking into the Rules tab.
 *
 * @remarks
 * - Shared by the membership-source and rules sections, so a rule looks and behaves the same
 *   wherever it is listed.
 * - With `onSelect` it is a `ListRow` rendered as a button whose accessible name names the
 *   rule. Without one it is a static row.
 *
 * @see docs/component-primitives.md
 */
import React from 'react';
import Icon from '../../shared/Icon';
import ListRow from '../../shared/ListRow';

/** Props for {@link RuleLinkRow}. */
interface RuleLinkRowProps {
  /** Rule name: the row's visible label and the basis of its accessible name. */
  name: string;
  /** Optional right-aligned node (a status pill, a member count). */
  trailing?: React.ReactNode;
  /** Optional secondary line under the name (e.g. the condition expression). */
  detail?: string;
  /** Deep-links this rule in the Rules tab. Omit to render a non-interactive row. */
  onSelect?: () => void;
}

const rowLayout = 'flex w-full items-center justify-between gap-3';

/** Renders one rule row, as a button when it can deep-link into the Rules tab. */
const RuleLinkRow: React.FC<RuleLinkRowProps> = ({ name, trailing, detail, onSelect }) => {
  const body = (
    <>
      <span className="flex min-w-0 flex-col items-start text-left">
        <span className="flex min-w-0 items-start gap-1.5">
          <span className="line-clamp-2 break-words text-sm text-neutral-900">{name}</span>
          {onSelect && (
            <span aria-hidden="true" className="flex shrink-0 text-neutral-400">
              <Icon type="chevron-right" size="sm" />
            </span>
          )}
        </span>
        {detail && (
          <span className="mt-0.5 break-all font-mono text-xs text-neutral-500">{detail}</span>
        )}
      </span>
      {trailing && <span className="shrink-0">{trailing}</span>}
    </>
  );

  if (!onSelect) {
    return (
      <ListRow density="row" className={rowLayout}>
        {body}
      </ListRow>
    );
  }

  return (
    <ListRow
      as="button"
      density="row"
      onClick={onSelect}
      ariaLabel={`Open rule ${name} in the Rules tab`}
      className={rowLayout}
    >
      {body}
    </ListRow>
  );
};

export default RuleLinkRow;
