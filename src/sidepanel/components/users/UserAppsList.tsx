/**
 * @module sidepanel/components/users/UserAppsList
 * @description The Users tab's Apps pane: which apps this user has, and which group grants each one.
 *
 * The granting group arrives with the list: `getUserApps` asks for
 * `expand=user/{id}` and Okta names the group in that embed, so there is no
 * per-row "name the group" button. `useUserApps` handles the minority of rows the
 * embed left silent, once.
 *
 * Three things this pane will not do:
 *
 * - **Render a `Direct` badge as "direct only"** — Okta reports one scope per
 *   app-user and prefers `USER`, so a `Direct` row that also names a group shows
 *   both, with the caveat on the badge's `title`.
 * - **Render an unknown source as an empty line** — such a row says so, in italic.
 * - **Render a partial walk as a complete answer** — `complete: false` raises a
 *   standing warning above the list.
 *
 * Filter, bucket and disclosure state are local `useState`: the panes are hidden
 * rather than unmounted, so that state survives a pane switch. All display state
 * is derived by {@link module:sidepanel/components/users/appSourceSummary}, which
 * has no I/O.
 *
 * Rows are ticked in Select mode, backed by the panel-wide basket through
 * {@link module:sidepanel/selection/useRungSelection}. Resolution runs against
 * `apps`, the complete assignment list, never the filtered `visible` rows, so a
 * pick survives a filter change; *Select all shown* adds `visible` and
 * *Deselect shown* removes only `visible`, and a batch the basket refuses is
 * reported through a dismissible `AlertMessage`.
 */
import React, { useCallback, useMemo, useState } from 'react';
import {
  AlertMessage,
  EmptyState,
  FilterPill,
  Input,
  ListSelectionControls,
  SelectModeScope,
  Skeleton,
  useSelectMode,
} from '../shared';
import Icon from '../shared/Icon';
import UserAppRow from './UserAppRow';
import { summarizeAppSources, type AppSourceBucket } from './appSourceSummary';
import { SELECTION_LIMIT } from '../../selection/selectionStore';
import { useRungSelection } from '../../selection/useRungSelection';
import type { GroupMembership } from '../../../shared/types';
import type { UserAppAssignment } from '../../hooks/useOktaApi/userOperations';

/** The pill set, in the order it renders. `all` is not a bucket — it is the absence of one. */
type AppFilter = 'all' | AppSourceBucket;

/** Pill labels, keyed so a new bucket is a compile error here rather than a missing pill. */
const FILTER_LABELS: Record<AppFilter, string> = {
  all: 'All',
  direct: 'Direct',
  viaGroup: 'Via group',
  unknown: 'Unknown',
};

const FILTER_ORDER: readonly AppFilter[] = ['all', 'direct', 'viaGroup', 'unknown'];

/** Props for {@link UserAppsList}. */
export interface UserAppsListProps {
  /**
   * The user's app assignments, with `grantGroupId` filled in wherever it is
   * known. Supplied by `useUserApps`; this component performs no I/O.
   */
  apps: UserAppAssignment[];
  /**
   * The user's group memberships, used only to name a group Okta already credited
   * and to explain how that group was itself granted.
   *
   * `undefined` when the list has not been read. Treated as empty here — and only
   * here — because of the sentence above: an unread list costs a group name, never
   * a claimed source.
   */
  memberships: GroupMembership[] | undefined;
  /** Shows row placeholders instead of the list. */
  isLoading: boolean;
  /**
   * Whether the pagination walk behind {@link apps} finished. `false` raises a
   * non-dismissible warning.
   */
  complete: boolean;
  /** Okta origin for the per-row admin-console deep links; they hide when absent. */
  oktaOrigin?: string | null;
}

/** Lists a user's app assignments with the group behind each one. */
const UserAppsList: React.FC<UserAppsListProps> = ({
  apps,
  memberships,
  isLoading,
  complete,
  oktaOrigin,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<AppFilter>('all');
  /*
    What the basket refused, in the reader's words. Null in every other state —
    there is no resting banner here, only the sentence a refusal owes.
  */
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);

  const { rows, counts, summary } = useMemo(
    () => summarizeAppSources(apps, memberships ?? []),
    [apps, memberships],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(
      (row) =>
        (filter === 'all' || row.bucket === filter) &&
        // `filterText` carries both the app label and the granting group name.
        (needle === '' || row.filterText.includes(needle)),
    );
  }, [rows, filter, query]);

  /*
    The **full** assignment list, never `visible`. `useRungSelection` resolves
    ids against whatever list it is handed, so passing the filtered rows would
    drop a pick the moment a filter or bucket pill hid its row.
  */
  const selection = useRungSelection('app', apps, (app) => app.label);
  const { selectShown, deselectShown } = selection;
  const selectMode = useSelectMode();
  const selectedHere = selection.selectedEntities.length;
  const allFilteredSelected =
    visible.length > 0 && visible.every((row) => selection.selectedIds.has(row.id));
  const anyShownSelected = visible.some((row) => selection.selectedIds.has(row.id));

  const handleSelectShown = useCallback(() => {
    const outcome = selectShown(visible.map((row) => row.id));
    setSelectionNotice(
      outcome.refused > 0
        ? `Selecting ${outcome.refused.toLocaleString()} apps would take the selection past its ` +
            `limit of ${SELECTION_LIMIT.toLocaleString()}, so nothing changed. Narrow the filters ` +
            `and try again.`
        : null,
    );
  }, [selectShown, visible]);

  const handleDeselectShown = useCallback(() => {
    deselectShown(visible.map((row) => row.id));
    setSelectionNotice(null);
  }, [deselectShown, visible]);

  const clearFilters = () => {
    setQuery('');
    setFilter('all');
  };

  if (isLoading) {
    return (
      <div className="space-y-(--sp-rung)">
        <Skeleton variant="row" size="lg" count={4} label="Loading app assignments…" />
      </div>
    );
  }

  return (
    <SelectModeScope mode={selectMode}>
      <div className="space-y-(--sp-rung)">
        {!complete && (
          // Not dismissible: the caveat describes the list itself.
          <AlertMessage
            message={{
              type: 'warning',
              text: 'This list may be incomplete — the walk of this user’s app assignments did not finish, so it is short by an unknown number of apps. Treat any count or “not assigned” conclusion drawn from it as unavailable rather than as zero.',
            }}
          />
        )}

        {rows.length > 0 && (
          <div className="flex flex-wrap-reverse items-center justify-between gap-x-3 gap-y-1">
            {summary ? (
              <p className="text-xs text-neutral-600">
                {summary}
                {/* Omitted at zero rather than rendered `0 selected` — an empty
                  basket is an absence, not a figure the reader asked for. */}
                {selectedHere > 0 && (
                  <span className="ml-2 text-xs font-normal tabular-nums text-primary-text">
                    · {selectedHere.toLocaleString()} selected
                  </span>
                )}
              </p>
            ) : (
              <span />
            )}
            <ListSelectionControls
              selectMode={selectMode}
              shown={{
                boundary:
                  visible.length === 0
                    ? 'none-selectable'
                    : allFilteredSelected
                      ? 'all-taken'
                      : 'available',
                anyShownSelected,
                onSelectShown: handleSelectShown,
                onDeselectShown: handleDeselectShown,
                selectShownTitle:
                  visible.length === 0
                    ? 'No apps match the current search and filters'
                    : allFilteredSelected
                      ? `All ${visible.length.toLocaleString()} apps matching the current search and filters are already selected`
                      : `Add the ${visible.length.toLocaleString()} apps matching the current search and filters to the selection; apps ticked elsewhere stay ticked`,
                deselectShownTitle:
                  'Untick the apps matching the current search and filters; apps ticked elsewhere stay ticked',
              }}
            />
          </div>
        )}

        {/* Only ever a refusal — see `handleSelectShown`. */}
        {selectionNotice && (
          <AlertMessage
            message={{ text: selectionNotice, type: 'danger' }}
            onDismiss={() => setSelectionNotice(null)}
          />
        )}

        <Input
          size="sm"
          value={query}
          onChange={setQuery}
          type="search"
          ariaLabel="Filter apps or granting group"
          placeholder="Filter apps or granting group…"
          icon={<Icon type="search" size="sm" className="text-neutral-400" />}
        />

        <div className="flex flex-wrap gap-(--sp-inline)">
          {FILTER_ORDER.map((key) => (
            <FilterPill
              key={key}
              active={filter === key}
              onClick={() => setFilter(key)}
              // The count is on the pill so an empty bucket reads as empty rather
              // than as a broken filter.
              title={key === 'all' ? `${rows.length} apps` : `${counts[key]} apps`}
            >
              {FILTER_LABELS[key]} {key === 'all' ? rows.length : counts[key]}
            </FilterPill>
          ))}
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon="app"
            title="No apps assigned"
            description="Okta reports no application assignments for this user."
          />
        ) : visible.length === 0 ? (
          <EmptyState
            icon="app"
            title="No apps match"
            description="No app matches this filter. Clearing it brings the whole list back."
            actions={[{ label: 'Clear filters', onClick: clearFilters, variant: 'secondary' }]}
          />
        ) : (
          <ul className="space-y-(--sp-rung)">
            {visible.map((row) => (
              <UserAppRow
                key={row.id}
                row={row}
                oktaOrigin={oktaOrigin}
                selected={selection.selectedIds.has(row.id)}
                onToggleSelect={selection.toggleSelect}
              />
            ))}
          </ul>
        )}
      </div>
    </SelectModeScope>
  );
};

export default UserAppsList;
