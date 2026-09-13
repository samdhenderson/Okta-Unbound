/**
 * @module sidepanel/components/users/UserAppsList
 * @description The Users tab's Apps pane: which apps this user has, and which group grants each one.
 *
 * ## The group is named on load
 *
 * An earlier design put a "Name the group" button on every group-granted row,
 * because naming the grantor was assumed to cost a request per app. It does not:
 * `getUserApps` already asks for `expand=user/{id}`, and Okta names the granting
 * group in that embed. So the answer arrives with the list, and there is no
 * per-row button here at all — `useUserApps` handles the minority of rows the
 * embed left silent, once, as a tracked and cancellable operation.
 *
 * ## Three things this pane will not do
 *
 * - **Render a `Direct` badge as "direct only".** Okta reports one scope per
 *   app-user and prefers `USER`, so a `Direct` row that also names a group shows
 *   both, and the caveat rides on the badge's `title` in every state.
 * - **Render an unknown source as an empty line.** A row with no known grantor
 *   says so, in italic, in `AppScopeIndicator`'s own words.
 * - **Render a partial walk as a complete answer.** `complete: false` raises a
 *   standing warning above the list rather than letting a short list read as
 *   this user's whole access.
 *
 * Filter, bucket and disclosure state are local `useState`. The panes are hidden
 * rather than unmounted (ADR-0016/0018), so that state survives a pane switch
 * without being lifted into the tab (`docs/state-management.md`).
 *
 * All display state is derived by {@link module:sidepanel/components/users/appSourceSummary},
 * which has no I/O — scrolling this list cannot trigger a request.
 *
 * ## Selection
 *
 * Rows carry a checkbox, backed by the panel-wide basket through
 * {@link module:sidepanel/selection/useRungSelection}. Ticking an app here is
 * the same basket entry as ticking it wherever else the app appears — the
 * basket is keyed by `{kind, id}`.
 *
 * Resolution runs against `apps`, the user's **complete** assignment list, never
 * the filtered `visible` rows — a pick must survive a filter or bucket-pill
 * change, which is exactly {@link module:sidepanel/selection/useRungSelection}'s
 * documented invariant. Select-all acts on `visible`, because narrowing the list
 * is how the reader says who they mean; a refused batch (the basket's cap) is
 * reported through the same `AlertMessage` this pane already uses for the
 * incomplete-walk warning, dismissible rather than standing.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { AlertMessage, Button, EmptyState, FilterPill, Input, Skeleton } from '../shared';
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
   * The user's app assignments, with `grantGroupId` already filled in wherever it
   * is known. Supplied by `useUserApps`; this component performs no I/O.
   */
  apps: UserAppAssignment[];
  /**
   * The user's group memberships, used only to name a group Okta already credited
   * and to explain how that group was itself granted.
   */
  memberships: GroupMembership[];
  /** Shows row placeholders instead of the list. */
  isLoading: boolean;
  /**
   * Whether the pagination walk behind {@link apps} finished. `false` raises a
   * non-dismissible warning: a list short by an unknown amount must never be read
   * as this user's complete access.
   */
  complete: boolean;
  /** Okta origin for the per-row admin-console deep links; they hide when absent. */
  oktaOrigin?: string | null;
}

/**
 * Lists a user's app assignments with the group behind each one.
 *
 * @param props - See {@link UserAppsListProps}.
 */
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
    () => summarizeAppSources(apps, memberships),
    [apps, memberships],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(
      (row) =>
        (filter === 'all' || row.bucket === filter) &&
        // `filterText` already carries the app label and the granting group name,
        // so one field matches both halves of the placeholder's promise.
        (needle === '' || row.filterText.includes(needle)),
    );
  }, [rows, filter, query]);

  /*
    The **full** assignment list, never `visible`. `useRungSelection` resolves
    ids against whatever list it is handed, so passing the filtered rows would
    drop a pick the moment a filter or bucket pill hid its row.
  */
  const selection = useRungSelection('app', apps, (app) => app.label);
  const { replaceSelection, deselectAll } = selection;
  const selectedHere = selection.selectedEntities.length;
  const allFilteredSelected =
    visible.length > 0 && visible.every((row) => selection.selectedIds.has(row.id));

  const handleSelectAll = useCallback(() => {
    const outcome = replaceSelection(visible.map((row) => row.id));
    setSelectionNotice(
      outcome.refused > 0
        ? `Selecting ${outcome.refused.toLocaleString()} apps would take the selection past its ` +
            `limit of ${SELECTION_LIMIT.toLocaleString()}, so nothing changed. Narrow the filters ` +
            `and try again.`
        : null,
    );
  }, [replaceSelection, visible]);

  const handleDeselectAll = useCallback(() => {
    deselectAll();
    setSelectionNotice(null);
  }, [deselectAll]);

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
    <div className="space-y-(--sp-rung)">
      {!complete && (
        // Deliberately not dismissible. The caveat describes the list itself, so
        // it must remain true for as long as the list is on screen.
        <AlertMessage
          message={{
            type: 'warning',
            text: 'This list may be incomplete — the walk of this user’s app assignments did not finish, so it is short by an unknown number of apps. Treat any count or “not assigned” conclusion drawn from it as unavailable rather than as zero.',
          }}
        />
      )}

      {rows.length > 0 && (
        <div className="flex items-center justify-between gap-3">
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
          <div className="flex shrink-0 items-center gap-(--sp-inline)">
            {selectedHere > 0 && (
              <Button
                variant="link"
                size="xs"
                onClick={handleDeselectAll}
                title="Clear every selected app, including any picked on another screen"
              >
                Deselect all
              </Button>
            )}
            <Button
              variant="link"
              size="xs"
              onClick={handleSelectAll}
              disabled={visible.length === 0 || allFilteredSelected}
              title={
                visible.length === 0
                  ? 'No apps match the current search and filters'
                  : allFilteredSelected
                    ? `All ${visible.length.toLocaleString()} apps matching the current search and filters are already selected`
                    : `Replace the app selection with the ${visible.length.toLocaleString()} apps matching the current search and filters`
              }
            >
              Select all
            </Button>
          </div>
        </div>
      )}

      {/* Only ever a refusal — see `handleSelectAll`. */}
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
            // The count is on the pill rather than only in the summary, so a
            // reader can see that filtering to an empty bucket found nothing
            // because there is nothing, not because the filter is broken.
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
  );
};

export default UserAppsList;
