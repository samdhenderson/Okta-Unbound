/**
 * @module sidepanel/components/groups/GroupListItem
 * @description One compact, scannable row in the groups list, built around one question:
 * where do this group's members come from?
 *
 * @remarks
 * - The identity line is the Okta description, falling back to the group id when the
 *   description is blank, so the line never renders empty.
 * - State is encoded by the member-source meter, which is also where the member count lives.
 *   The meter renders only from a breakdown already banked in
 *   {@link module:sidepanel/cache/memberSourceCache}, read through
 *   {@link module:sidepanel/hooks/useCachedMemberSource}, which has no API access.
 *   Computing one costs `ceil(N/200)` member requests, so the row offers an explicit
 *   "analyze" action that hands the job to the detail view.
 * - The row's one action is opening the group (`View group details`). Nothing expands in
 *   place. The two section controls on the row are Analyze and Open in Okta.
 * - The action icons are revealed on hover, on `:focus-within`, and permanently on touch
 *   devices, which have no hover.
 * - Ticking belongs to Select mode. The row passes `ListRow` a `selection`, and the shared
 *   row draws the mark: collapsed at rest, open in Select mode (a tap anywhere on the row
 *   then ticks it instead of opening the group), and always shown while ticked.
 * - The card around the row is the shared {@link module:sidepanel/components/shared/ListRow}
 *   with no `body`: an entity row never expands.
 *
 * @see docs/component-primitives.md
 */
import React, { useCallback, useMemo, memo } from 'react';
import { IconButton, ListRow, StretchedButton } from '../shared';
import Icon from '../shared/Icon';
import GroupListItemSignal from './GroupListItemSignal';
import { summarizeGroupRow } from './groupSourceSummary';
import { useCachedMemberSource } from '../../hooks/useCachedMemberSource';
import type { GroupSummary } from '../../../shared/types';
import { oktaAdminEntityUrl } from '../../../shared/utils/oktaUrl';
import { REVEAL_ON_HOVER } from '../shared/revealOnHover';
import { OKTA_PAGE_SIZE } from '../../../shared/utils/oktaPagination';

/** Props for {@link GroupListItem}. */
interface GroupListItemProps {
  /** The group to render. */
  group: GroupSummary;
  /** Whether this row is ticked. A ticked row shows its selection mark unconditionally. */
  selected: boolean;
  /** Toggles selection for this group's id. */
  onToggleSelect: (groupId: string) => void;
  /** Okta origin, enabling the "Open in Okta" deep link when present. */
  oktaOrigin?: string;
  /**
   * Opens this group's detail rung, the row's one action. When omitted the row
   * body is inert (no overlay button).
   */
  onOpenDetail?: (group: GroupSummary) => void;
  /**
   * Requests the (paid) member-source analysis for this group. Offered only while
   * no breakdown is cached; the handler is expected to run the analysis somewhere
   * that can show its cost and progress, and bank the result for the row to read.
   */
  onAnalyzeSource?: (group: GroupSummary) => void;
  /**
   * Warms the member cache the detail view reads, when a pointer rests on the row body
   * or focus lands on it (through `StretchedButton`'s `onIntent`). Called only for a
   * group whose member count is stated and fits one page ({@link OKTA_PAGE_SIZE}), so a
   * hover costs one request at most and never a walk. Omit it, as a hidden tab must,
   * and the row reads no intent.
   */
  onPrefetchMembers?: (group: GroupSummary) => void;
}

/**
 * Whether a group's members are worth fetching on a hover: a stated count that one
 * page of {@link OKTA_PAGE_SIZE} answers. An empty group has nothing to fetch, and
 * an unread count (`null`, no `expand=stats`) is not known to fit a page.
 */
function fitsOnePage(memberCount: number | null): boolean {
  return memberCount !== null && memberCount > 0 && memberCount <= OKTA_PAGE_SIZE;
}

/**
 * Memoised compact row for one group in the groups list.
 *
 * @remarks
 * It uses the default shallow compare, with no custom comparator. `group` objects come
 * from the groups list with stable per-id identity, so the shallow compare skips
 * unaffected rows exactly as effectively as a hand-written field list, and cannot drift
 * when the row grows a field.
 */
const GroupListItem: React.FC<GroupListItemProps> = memo(
  ({
    group,
    selected,
    onToggleSelect,
    oktaOrigin,
    onOpenDetail,
    onAnalyzeSource,
    onPrefetchMembers,
  }) => {
    const breakdown = useCachedMemberSource(group.id);
    const model = useMemo(() => summarizeGroupRow(group, breakdown), [group, breakdown]);

    const nameId = `group-row-name-${group.id}`;

    const handleToggleSelect = useCallback(() => {
      onToggleSelect(group.id);
    }, [onToggleSelect, group.id]);

    const handleOpenDetail = useCallback(() => {
      onOpenDetail?.(group);
    }, [onOpenDetail, group]);

    const prefetchable = Boolean(onPrefetchMembers) && fitsOnePage(group.memberCount);
    const handleIntent = useCallback(() => {
      onPrefetchMembers?.(group);
    }, [onPrefetchMembers, group]);

    const handleAnalyzeSource = useCallback(() => {
      onAnalyzeSource?.(group);
    }, [onAnalyzeSource, group]);

    const handleOpenInOkta = useCallback(() => {
      const url = oktaAdminEntityUrl(oktaOrigin, { type: 'group', id: group.id });
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    }, [oktaOrigin, group.id]);

    const canAnalyze = Boolean(onAnalyzeSource) && model.source.kind === 'unknown';

    return (
      <ListRow
        density="compact"
        state={selected ? 'selected' : 'default'}
        className="group/row"
        dataAttributes={{ 'data-group-id': group.id }}
        selection={{
          checked: selected,
          onToggle: handleToggleSelect,
          label: `Select ${group.name}`,
        }}
        // `relative` scopes the row-body overlay to the header. Controls inside the
        // header sit above it via `relative z-10`.
        headerClassName="relative flex items-start gap-(--sp-field)"
      >
        {onOpenDetail && (
          <StretchedButton
            label="View group details"
            describedBy={nameId}
            title={`Open the detail view for ${group.name}`}
            onClick={handleOpenDetail}
            onIntent={prefetchable ? handleIntent : undefined}
          />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-(--sp-inline)">
            {/*
              `title` carries the untruncated name for the visual reader when
              `truncate` clips it; the accessibility tree already has it from the
              visible text. Omitted rather than `""` when the name is empty.
            */}
            <h3
              id={nameId}
              className="min-w-0 truncate text-sm font-semibold text-neutral-900 group-hover/row:text-primary-text"
              title={group.name || undefined}
            >
              {group.name}
            </h3>

            <span
              className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium ${model.typeBadge.className}`}
            >
              {model.typeBadge.label}
            </span>

            {model.sourceApp && (
              <span
                className="shrink-0 truncate rounded-md border border-primary-highlight bg-primary-light px-2 py-0.5 text-xs font-medium text-primary-text"
                title={`Mastered by ${model.sourceApp}`}
              >
                {model.sourceApp}
              </span>
            )}

            <div className="relative z-10 ml-auto flex shrink-0 items-center gap-0.5">
              {canAnalyze && (
                <span className={REVEAL_ON_HOVER}>
                  <IconButton
                    label="Analyze member source"
                    title={`Analyze where ${group.name}'s ${model.memberCount === null ? '' : `${model.memberCount.toLocaleString()} `}${model.memberNoun} came from — reads them all once`}
                    onClick={handleAnalyzeSource}
                    size="sm"
                  >
                    <Icon type="chart" size="sm" />
                  </IconButton>
                </span>
              )}

              {oktaOrigin && (
                <span className={REVEAL_ON_HOVER}>
                  <IconButton label="Open in Okta" onClick={handleOpenInOkta} size="sm">
                    <Icon type="external-link" size="sm" />
                  </IconButton>
                </span>
              )}
            </div>
          </div>

          {/*
            The two interior lines the row typography contract names: a secondary
            line for the description, and the identifier treatment for the id
            fallback (`docs/component-primitives.md`).
          */}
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
  },
);

GroupListItem.displayName = 'GroupListItem';

export default GroupListItem;
