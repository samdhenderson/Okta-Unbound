/**
 * @module sidepanel/components/apps/AppListItem
 * @description A single expandable, read-only row in the Applications list.
 *
 * Collapsed, it shows the app's display label, its status badge, the app key and
 * sign-on mode, and the created date. Expanded, it reveals the ids/dates and —
 * lazily, only once opened — the app's user/group assignment counts, plus an
 * "Open in Okta" deep link. Memoised so unaffected rows skip re-render.
 *
 * The card is a {@link sidepanel/components/shared/ListRow} at `comfortable`
 * density — this row owns its interior only, never its chrome.
 *
 * The header toggles on click via a shared `StretchedButton` overlay, so the
 * whole row is operable by pointer *and* by keyboard; the trailing `IconButton`
 * stays as the visible signal that the row expands. Only the `IconButton`
 * carries `aria-expanded`/`aria-controls` and names the app, while the overlay's
 * shorter label reads the name from `aria-describedby`, so a screen reader never
 * hears the same string twice and only one control announces the state.
 *
 * The select checkbox is hidden at rest and revealed on hover or `:focus-within`
 * through the shared `REVEAL_ON_HOVER` string, and drawn unconditionally while
 * ticked. No `onToggleSelect` means no checkbox at all. It needs the overlay's
 * escape hatch (`relative z-10`), as does the trailing `IconButton`, or it sits
 * under the overlay and cannot be clicked.
 */
import React, { memo, useCallback, useId, useState } from 'react';
import {
  Checkbox,
  CopyableId,
  IconButton,
  ListRow,
  LoadingSpinner,
  OpenInOktaLink,
  REVEAL_ON_HOVER,
  StretchedButton,
} from '../shared';
import Icon from '../shared/Icon';
import { useEntityQuery } from '../../cache/useEntityQuery';
import { cacheKeys } from '../../cache/keys';
import type { AppAssignmentCounts } from '../../hooks/useOktaApi/appOperations';
import type { OktaAppListItem } from '../../../shared/schemas/okta';
import { formatDate, formatDateShort } from '../../../shared/utils/dateFormat';
import { appDisplayLabel, appStatusVariant, type AppStatusVariant } from './appFilters';
import { pluralNoun } from '../../../shared/utils/plural';

/** Badge token classes per status variant. */
const STATUS_BADGE: Record<AppStatusVariant, string> = {
  success: 'bg-success-light text-success-text border-success-light',
  danger: 'bg-danger-light text-danger-text border-danger-light',
  neutral: 'bg-neutral-50 text-neutral-700 border-neutral-200',
};

/** Props for {@link AppListItem}. */
export interface AppListItemProps {
  /** The app to render. */
  app: OktaAppListItem;
  /** Okta org origin, enabling the "Open in Okta" deep link when present. */
  oktaOrigin?: string;
  /**
   * Loads this app's assignment counts, only once the row is expanded, cached by
   * app id. Must be stable — it is a memo dependency of the row's query. The
   * read costs one request per 200 assignments where the org omits
   * `x-total-count`, which is why it waits for the disclosure.
   */
  fetchAssignmentCounts?: (appId: string) => Promise<AppAssignmentCounts | null>;
  /**
   * Whether this app sits in the selection basket. A ticked row paints
   * `ListRow state="selected"` and keeps its checkbox visible at rest.
   */
  selected?: boolean;
  /** Tick or untick this app, called with its id. Omitted means no checkbox. */
  onToggleSelect?: (appId: string) => void;
}

/** The lazily-loaded users/groups assignment summary shown in an expanded row. */
const AssignmentCounts: React.FC<{
  appId: string;
  enabled: boolean;
  fetchAssignmentCounts: (appId: string) => Promise<AppAssignmentCounts | null>;
}> = ({ appId, enabled, fetchAssignmentCounts }) => {
  // Same cache key and shape as the app Overview's own counts read
  // (`cacheKeys.appAssignmentCounts`): both screens are mounted at once, so
  // whichever the user reaches first warms the other.
  const { data, isLoading, error } = useEntityQuery<AppAssignmentCounts | null>(
    cacheKeys.appAssignmentCounts(appId),
    () => fetchAssignmentCounts(appId),
    { enabled },
  );

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-xs text-neutral-500">
        <LoadingSpinner size="sm" />
        <span>Counting assignments…</span>
      </div>
    );
  }

  if (error || !data) {
    return <p className="text-xs text-neutral-500">Assignment counts unavailable.</p>;
  }

  return (
    <div className="flex flex-wrap gap-(--sp-inline) text-xs">
      <span className="px-2 py-0.5 rounded-md font-medium bg-primary-light text-primary-text border border-primary-highlight">
        {data.users.toLocaleString()} {pluralNoun(data.users, 'user')}
      </span>
      <span className="px-2 py-0.5 rounded-md font-medium bg-primary-light text-primary-text border border-primary-highlight">
        {data.groups.toLocaleString()} {pluralNoun(data.groups, 'group')}
      </span>
    </div>
  );
};

/** Memoised expandable row for one application. */
const AppListItem: React.FC<AppListItemProps> = memo(
  ({ app, oktaOrigin, fetchAssignmentCounts, selected = false, onToggleSelect }) => {
    const [expanded, setExpanded] = useState(false);
    const detailsId = useId();
    const labelId = useId();
    const toggleExpanded = useCallback(() => setExpanded((prev) => !prev), []);

    const label = appDisplayLabel(app);
    const status = app.status ?? 'UNKNOWN';

    return (
      /*
        `ListRow` owns the card's border, radius, hover and padding. The disclose
        panel goes in `body` so the density padding wraps the header only and the
        panel's separator runs edge to edge; `body` also supplies
        `overflow-hidden`, so a body animating from `0fr` clips to the corners.
      */
      <ListRow
        density="comfortable"
        state={selected ? 'selected' : 'default'}
        dataAttributes={{ 'data-app-id': app.id }}
        // `group/row` scopes `REVEAL_ON_HOVER`; `group/item` is this row's own
        // hover marker for its title colour.
        className="group/item group/row relative"
        body={
          /*
            `.disclose` animates `grid-template-rows` 0fr→1fr, so the body stays
            mounted while closed, held out of the tab order by `inert`.
            `AssignmentCounts`' `enabled={expanded}` gate is what defers the fetch.
          */
          <div
            id={detailsId}
            className="disclose"
            data-open={expanded}
            inert={!expanded || undefined}
          >
            <div>
              <div className="px-4 pb-4 pt-2 border-t border-neutral-100 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                  <div className="p-2 bg-neutral-50 rounded-md border border-neutral-200">
                    <div className="text-xs font-medium text-neutral-600 mb-0.5">
                      Application ID
                    </div>
                    {/*
                      `w-full` gives the wrapper the cell's full width rather than
                      shrink-to-fit, so the app id lays out on one line. The label
                      folds the id in: several rows can be open at once, and two
                      apps can share a display label.
                    */}
                    <CopyableId
                      value={app.id}
                      label={`Copy application id for ${label} (${app.id})`}
                      className="w-full"
                    />
                  </div>

                  {/* No "Sign-on mode" tile: the header badge above already states it. */}
                  {app.created && (
                    <div className="p-2 bg-neutral-50 rounded-md border border-neutral-200">
                      <div className="text-xs font-medium text-neutral-600 mb-0.5">Created</div>
                      <div className="text-xs text-neutral-900">{formatDate(app.created)}</div>
                    </div>
                  )}

                  {app.lastUpdated && (
                    <div className="p-2 bg-neutral-50 rounded-md border border-neutral-200">
                      <div className="text-xs font-medium text-neutral-600 mb-0.5">
                        Last updated
                      </div>
                      <div className="text-xs text-neutral-900">{formatDate(app.lastUpdated)}</div>
                    </div>
                  )}
                </div>

                {fetchAssignmentCounts && (
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-neutral-600">Assignments</div>
                    <AssignmentCounts
                      appId={app.id}
                      enabled={expanded}
                      fetchAssignmentCounts={fetchAssignmentCounts}
                    />
                  </div>
                )}

                <OpenInOktaLink
                  oktaOrigin={oktaOrigin}
                  target={{ type: 'app', id: app.id, name: app.name }}
                />
              </div>
            </div>
          </div>
        }
      >
        {/*
          `relative` is the `StretchedButton` contract: the overlay stretches to
          its nearest positioned ancestor, which must be exactly the clickable
          region — the header, not the whole card (`ListRow`'s own `relative`
          would include the disclosure panel).
        */}
        <div className="relative flex items-start gap-3">
          <StretchedButton
            // Shorter than the `IconButton`'s label on purpose — `describedBy`
            // supplies the app label. No `expanded`/`controls` here: the trailing
            // `IconButton` is the single control that announces the state.
            label={expanded ? 'Hide details' : 'Show details'}
            describedBy={labelId}
            onClick={toggleExpanded}
          />
          {/*
            Hidden at rest and revealed on hover or keyboard focus — except while
            ticked, when it stays drawn unconditionally. `relative z-10`: a
            sibling control must sit above the overlay in stacking order, or it
            becomes unclickable.
          */}
          {onToggleSelect && (
            <div
              className={`relative z-10 flex items-center pt-0.5 ${selected ? '' : REVEAL_ON_HOVER}`}
            >
              <Checkbox
                checked={selected}
                onChange={() => onToggleSelect(app.id)}
                aria-label={`Select ${label}`}
              />
            </div>
          )}
          {/* Plain content: activation lives on the overlay behind it. */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <h3
                  id={labelId}
                  className="text-sm font-semibold text-neutral-900 truncate group-hover/item:text-primary-text transition-colors duration-(--dur-instant)"
                >
                  {label}
                </h3>

                <div className="flex flex-wrap items-center gap-(--sp-inline) mt-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-md text-xs font-medium border ${STATUS_BADGE[appStatusVariant(app.status)]}`}
                  >
                    {status}
                  </span>
                  {app.signOnMode && (
                    <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-neutral-50 text-neutral-700 border border-neutral-200">
                      {app.signOnMode}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <IconButton
                  // Names the app and stops there; disambiguating the rows that
                  // actually share a display label is `D-107`. This is the one
                  // control carrying `aria-expanded` for the row.
                  label={expanded ? `Collapse ${label}` : `Expand ${label}`}
                  onClick={toggleExpanded}
                  variant="ghost"
                  size="md"
                  expanded={expanded}
                  controls={detailsId}
                  // `relative z-10`: a sibling control must sit above the overlay
                  // in stacking order, or it becomes unclickable.
                  className="relative z-10"
                >
                  {/* Rotated rather than swapped for a `chevron-down`: the rotation animates. */}
                  <Icon
                    type="chevron-right"
                    size="sm"
                    className={`transition-transform duration-(--dur-instant) ${expanded ? 'rotate-90' : ''}`}
                  />
                </IconButton>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 mt-2 text-xs">
              {app.name && <span className="truncate font-mono text-neutral-500">{app.name}</span>}
              {app.created && (
                <span className="text-neutral-600" title="Created">
                  Created {formatDateShort(app.created)}
                </span>
              )}
            </div>
          </div>
        </div>
      </ListRow>
    );
  },
  (prev, next) =>
    prev.app === next.app &&
    prev.oktaOrigin === next.oktaOrigin &&
    prev.fetchAssignmentCounts === next.fetchAssignmentCounts &&
    prev.selected === next.selected &&
    prev.onToggleSelect === next.onToggleSelect,
);

AppListItem.displayName = 'AppListItem';

export default AppListItem;
