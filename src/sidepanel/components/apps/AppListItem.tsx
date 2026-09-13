/**
 * @module sidepanel/components/apps/AppListItem
 * @description A single expandable, read-only row in the Applications list.
 *
 * Collapsed, it shows the app's display label, its status badge, the app key and
 * sign-on mode, and the created date. Expanded, it reveals the ids/dates and —
 * lazily, only once opened — the app's user/group assignment counts, plus an
 * "Open in Okta" deep link. Memoised so unaffected rows skip re-render.
 *
 * The card itself is a {@link sidepanel/components/shared/ListRow} at
 * `comfortable` density — this row owns its interior only, never its chrome
 * (ADR-0029).
 *
 * ## The checkbox costs this row nothing
 *
 * The row's expand toggle is a mouse-only `onClick` on a plain `<div>` — never a
 * real interactive element (no role, no keyboard route; see the comment beside
 * it) — so there is no `nested-interactive` risk in adding a checkbox beside it.
 * Hidden at rest and revealed on hover or `:focus-within` through the shared
 * {@link module:sidepanel/components/shared/revealOnHover} string, and drawn
 * unconditionally while ticked, or a selection would fade out from under the
 * reader as they scrolled. `onToggleSelect` absent ⇒ no checkbox at all
 * (ADR-0039).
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
} from '../shared';
import Icon from '../shared/Icon';
import { useEntityQuery } from '../../cache/useEntityQuery';
import { cacheKeys } from '../../cache/keys';
import type { AppAssignmentCounts } from '../../hooks/useOktaApi/appOperations';
import type { OktaAppListItem } from '../../../shared/schemas/okta';
import { formatDate, formatDateShort } from '../../../shared/utils/dateFormat';
import { appDisplayLabel, appStatusVariant, type AppStatusVariant } from './appFilters';

/** Badge token classes per status variant (`danger`, never `error` — ADR-0002). */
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
   * Loads this app's assignment counts. Called only once the row is expanded,
   * and cached by app id. Must be stable — it is a memo dependency of the row's
   * query. Two requests where the org sends `x-total-count`, one per 200
   * assignments where it does not; either way it is not free, which is why it
   * waits for the disclosure.
   */
  fetchAssignmentCounts?: (appId: string) => Promise<AppAssignmentCounts | null>;
  /**
   * Whether this app sits in the selection basket. A ticked row paints
   * `ListRow state="selected"` and keeps its checkbox visible at rest.
   */
  selected?: boolean;
  /**
   * Tick or untick this app, called with its id. **Omitted means no checkbox is
   * rendered at all** — a surface that assembles no cohort draws no control for
   * one (ADR-0039).
   */
  onToggleSelect?: (appId: string) => void;
}

/** The lazily-loaded users/groups assignment summary shown in an expanded row. */
const AssignmentCounts: React.FC<{
  appId: string;
  enabled: boolean;
  fetchAssignmentCounts: (appId: string) => Promise<AppAssignmentCounts | null>;
}> = ({ appId, enabled, fetchAssignmentCounts }) => {
  // Same key, same shape as the app Overview's own counts read
  // (`useAppOverviewData`): both screens are mounted at once (ADR-0018), so sharing
  // one entry means whichever the user reaches first warms the other — and, unlike
  // the two-shapes-one-key arrangement this replaced, neither can corrupt the other.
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
        {data.users.toLocaleString()} user{data.users === 1 ? '' : 's'}
      </span>
      <span className="px-2 py-0.5 rounded-md font-medium bg-primary-light text-primary-text border border-primary-highlight">
        {data.groups.toLocaleString()} group{data.groups === 1 ? '' : 's'}
      </span>
    </div>
  );
};

/** Memoised expandable row for one application. */
const AppListItem: React.FC<AppListItemProps> = memo(
  ({ app, oktaOrigin, fetchAssignmentCounts, selected = false, onToggleSelect }) => {
    const [expanded, setExpanded] = useState(false);
    const detailsId = useId();
    const toggleExpanded = useCallback(() => setExpanded((prev) => !prev), []);

    const label = appDisplayLabel(app);
    const status = app.status ?? 'UNKNOWN';

    return (
      /*
        `ListRow` owns the card's border, radius, hover and padding (ADR-0029).
        The padding boundary is the reason this row passes `body` rather than
        putting the disclose panel in `children`: with `body` the density padding
        moves off the card and onto a wrapper around the header only, so the
        panel keeps its own `px-4 pb-4 pt-2` and its separator still runs edge to
        edge. `ListRow` also supplies `overflow-hidden` in that mode, so a body
        animating from `0fr` clips against the rounded corners. Only `group/item`
        and `relative` stay in `className` — layout and behaviour, not chrome.
      */
      <ListRow
        density="comfortable"
        state={selected ? 'selected' : 'default'}
        dataAttributes={{ 'data-app-id': app.id }}
        // `group/row` is the marker `REVEAL_ON_HOVER`'s variants are scoped to;
        // `group/item` is this row's own pre-existing hover marker for its title
        // colour. Two named groups on one element is a supported Tailwind shape.
        className="group/item group/row relative"
        body={
          /*
            `.disclose` animates `grid-template-rows` between 0fr and 1fr, so the
            body collapses to zero height with no JS measurement and stays mounted
            while closed (held out of the tab order and accessible tree via
            `inert`) rather than unmounting — `AssignmentCounts`' own
            `enabled={expanded}` gate is what keeps its fetch from firing until
            the row is actually opened.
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
                      The shared `CopyableId` owns the identifier recipe — the
                      `font-mono text-xs text-neutral-500` contract plus a ghost
                      copy control — replacing the `break-all` id text that had
                      no copy affordance at all. `w-full` gives the wrapper the
                      cell's full width rather than shrink-to-fit, so the
                      20-character app id lays out on one line and its
                      `truncate` never actually bites.

                      The label names the app and folds the id in (I-010):
                      several rows can be expanded at once, so a screenful of
                      controls all called "Copy application id" would not say
                      copy *which* — and two apps can legitimately share a
                      display label, so the name alone is not always enough.
                    */}
                    <CopyableId
                      value={app.id}
                      label={`Copy application id for ${label} (${app.id})`}
                      className="w-full"
                    />
                  </div>

                  {/*
                    No "Sign-on mode" tile here: once expanded, the collapsed
                    header's badge (below, still visible above this grid) already
                    states it. Restating it in a tile would be the same fact twice
                    on screen at once for zero new information.
                  */}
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
        <div className="flex items-start gap-3">
          {/*
            Hidden at rest and revealed on hover or keyboard focus — except while
            ticked, when it stays drawn unconditionally, or a pick would vanish
            out from under the reader as they scrolled.
          */}
          {onToggleSelect && (
            <div className={`flex items-center pt-0.5 ${selected ? '' : REVEAL_ON_HOVER}`}>
              <Checkbox
                checked={selected}
                onChange={() => onToggleSelect(app.id)}
                aria-label={`Select ${label}`}
              />
            </div>
          )}
          {/*
            No keyboard affordance on this body — activation is available on the
            adjacent Expand/Collapse `IconButton`, and giving the row itself one
            means a `StretchedButton` overlay. Deliberately out of scope here.
          */}
          <div className="press-subtle flex-1 min-w-0 cursor-pointer" onClick={toggleExpanded}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-neutral-900 truncate group-hover/item:text-primary-text transition-colors duration-(--dur-instant)">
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
                  // Names the app, and deliberately stops there (D-103). A bare
                  // "Expand" is ambiguous on *every* row, which is a real defect
                  // worth the words; the id is not appended because two apps
                  // sharing a display label is rare and every row would pay for
                  // it — the same trade that keeps ids out of `EntityLink`'s
                  // chip. Disambiguating only the rows that actually collide is
                  // `D-107`. The copy control below still carries the id,
                  // because the id is what that control copies.
                  label={expanded ? `Collapse ${label}` : `Expand ${label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleExpanded();
                  }}
                  variant="ghost"
                  size="md"
                  expanded={expanded}
                  controls={detailsId}
                >
                  {/*
                    The registry glyph, rotated rather than swapped for a
                    `chevron-down`: the rotation is what animates the open/close.
                  */}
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
