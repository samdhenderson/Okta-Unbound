/**
 * @module guide/chapters/groups/GroupRow
 * @description One list row of the Groups chapter, composed from the pieces `GroupListItem` renders.
 * @see docs/guide.md
 */
import React, { useMemo } from 'react';
import { ListRow } from '../../../sidepanel/components/shared';
import GroupListItemSignal from '../../../sidepanel/components/groups/GroupListItemSignal';
import { summarizeGroupRow } from '../../../sidepanel/components/groups/groupSourceSummary';
import type { GroupSummary } from '../../../shared/types';
import type { MemberSourceBreakdown } from '../../../shared/membership/groupSource';

/** Props for the list scene's row. */
interface GroupRowProps {
  /** The group on the row. */
  group: GroupSummary;
  /** The banked member-source split, or `null` when none has been analyzed. */
  breakdown: MemberSourceBreakdown | null;
}

/**
 * One list row, composed from the pieces `GroupListItem` renders: the shared
 * card, the type badge and the signal line. The row's one action is to open the
 * group; nothing on it expands in place.
 */
export const GroupRow: React.FC<GroupRowProps> = ({ group, breakdown }) => {
  const model = useMemo(() => summarizeGroupRow(group, breakdown), [group, breakdown]);
  return (
    <ListRow density="compact" headerClassName="flex items-start gap-(--sp-field)">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-(--sp-inline)">
          <h3 className="min-w-0 truncate text-sm font-semibold text-neutral-900">{group.name}</h3>
          <span
            className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium ${model.typeBadge.className}`}
          >
            {model.typeBadge.label}
          </span>
          {model.sourceApp && (
            <span className="shrink-0 truncate rounded-md border border-primary-highlight bg-primary-light px-2 py-0.5 text-xs font-medium text-primary-text">
              {model.sourceApp}
            </span>
          )}
        </div>
        {/* The row's two interior lines, as `docs/component-primitives.md` sets them: the
            description in secondary text, and the id fallback in the
            identifier treatment the panel gives it. */}
        <p
          className={`mt-0.5 truncate text-xs ${
            model.identity.kind === 'id' ? 'font-mono text-neutral-500' : 'text-neutral-600'
          }`}
          title={model.identity.title}
        >
          {model.identity.text}
        </p>
        <GroupListItemSignal model={model} />
      </div>
    </ListRow>
  );
};
