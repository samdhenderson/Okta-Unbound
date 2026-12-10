/**
 * @module sidepanel/components/apps/AppListItem
 * @description One application as a list row: a click opens the app's detail rung.
 *
 * @remarks
 * - The row shows the app's display label, its status and sign-on mode in the words the rung's
 *   header uses, the app key and the created date. Its one action is opening the app, and
 *   nothing expands in place. The id, timestamps and assignment counts are the rung's header
 *   facts and Access pane.
 * - Memoised, so unaffected rows skip re-render.
 * - The card is a {@link sidepanel/components/shared/ListRow} at `card` density. This
 *   row owns its interior only, never its chrome. The header is covered by a shared
 *   `StretchedButton` overlay whose short label reads the app label from `aria-describedby`.
 * - Ticking is the row's `selection`: the shared row draws the mark, and in the list's Select
 *   mode a tap anywhere ticks instead of opening. No `onToggleSelect` means no mark at all.
 *
 * @see docs/component-primitives.md
 */
import React, { memo, useCallback, useId } from 'react';
import { ListRow, StretchedButton } from '../shared';
import type { OktaAppListItem } from '../../../shared/schemas/okta';
import { formatDateShort } from '../../../shared/utils/dateFormat';
import { appDisplayLabel, appStatusVariant, type AppStatusVariant } from './appFilters';
import { appStatusWord, signOnModeLabel } from './detail/appIdentity';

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
  /** Whether this app sits in the selection basket. */
  selected?: boolean;
  /** Tick or untick this app, called with its id. Omitted means no mark. */
  onToggleSelect?: (appId: string) => void;
  /** Open this app's detail rung: the row's one action. */
  onOpenDetail: (app: OktaAppListItem) => void;
}

/** Memoised row for one application. */
const AppListItem: React.FC<AppListItemProps> = memo(
  ({ app, selected = false, onToggleSelect, onOpenDetail }) => {
    const labelId = useId();
    const openDetail = useCallback(() => onOpenDetail(app), [onOpenDetail, app]);
    const label = appDisplayLabel(app);

    return (
      <ListRow
        density="card"
        state={selected ? 'selected' : 'default'}
        dataAttributes={{ 'data-app-id': app.id }}
        selection={
          onToggleSelect
            ? {
                checked: selected,
                onToggle: () => onToggleSelect(app.id),
                label: `Select ${label}`,
              }
            : undefined
        }
        // `group/item` is this row's own hover marker for its title colour.
        className="group/item relative"
      >
        {/*
          `relative` is the `StretchedButton` contract: the overlay stretches to
          its nearest positioned ancestor, which must be exactly the clickable
          region.
        */}
        <div className="relative flex items-start gap-3">
          <StretchedButton
            label="View app details"
            describedBy={labelId}
            title={`Open the detail view for ${label}`}
            onClick={openDetail}
          />
          <div className="flex-1 min-w-0">
            <h3
              id={labelId}
              className="line-clamp-2 break-words text-sm font-semibold text-neutral-900 group-hover/item:text-primary-text transition-colors duration-(--dur-instant)"
            >
              {label}
            </h3>

            <div className="flex flex-wrap items-center gap-(--sp-inline) mt-1.5">
              {/* A status Okta did not report is withheld, never printed as a code. */}
              {app.status && (
                <span
                  className={`px-2 py-0.5 rounded-md text-xs font-medium border ${STATUS_BADGE[appStatusVariant(app.status)]}`}
                >
                  {appStatusWord(app.status)}
                </span>
              )}
              {app.signOnMode && (
                <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-neutral-50 text-neutral-700 border border-neutral-200">
                  {signOnModeLabel(app.signOnMode)}
                </span>
              )}
            </div>

            {/* The technical name and the created date, joined by a middot like the
                header summary's traits; both wrap whole, neither clips. */}
            {(app.name || app.created) && (
              <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 text-xs text-neutral-600">
                {app.name && (
                  <span className="break-all font-mono text-neutral-500">{app.name}</span>
                )}
                {app.name && app.created && <span aria-hidden="true">·</span>}
                {app.created && <span>Created {formatDateShort(app.created)}</span>}
              </p>
            )}
          </div>
        </div>
      </ListRow>
    );
  },
);

AppListItem.displayName = 'AppListItem';

export default AppListItem;
