/**
 * @module guide/chapters/apps/InventoryRow
 * @description One row of the Apps list in the shared row chrome, opening to ids and dates.
 * @see docs/guide.md
 */
import React, { useId, useState } from 'react';
import {
  Badge,
  CopyableId,
  IconButton,
  ListRow,
  OpenInOktaLink,
  StretchedButton,
} from '../../../sidepanel/components/shared';
import Icon from '../../../sidepanel/components/shared/Icon';
import { formatDate, formatDateShort } from '../../../shared/utils/dateFormat';
import { appDisplayLabel, appStatusVariant } from '../../../sidepanel/components/apps/appFilters';
import type { OktaAppListItem } from '../../../shared/schemas/okta';
import { DEMO_ORIGIN } from '../../../sidepanel/demo/org';

/**
 * One row of the Apps list, in the shared row chrome: what it is, whether it is
 * live, how it signs on. It opens the way the real row does, on the header or
 * the chevron, to the ids and dates. The assignment counts the real row fetches
 * on opening are left out: the guide never fetches.
 */
export const InventoryRow: React.FC<{ app: OktaAppListItem }> = ({ app }) => {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const labelId = useId();
  const toggle = () => setExpanded((current) => !current);
  const label = appDisplayLabel(app);

  return (
    <ListRow
      density="comfortable"
      className="group/item"
      body={
        <div
          id={detailsId}
          className="disclose"
          data-open={expanded}
          inert={!expanded || undefined}
        >
          <div>
            <div className="space-y-3 border-t border-neutral-100 px-4 pt-2 pb-4">
              <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                <div className="rounded-md border border-neutral-200 bg-neutral-50 p-2">
                  <div className="mb-0.5 text-xs font-medium text-neutral-600">Application ID</div>
                  <CopyableId
                    value={app.id}
                    label={`Copy application id for ${label}`}
                    className="w-full"
                  />
                </div>
                {app.created && (
                  <div className="rounded-md border border-neutral-200 bg-neutral-50 p-2">
                    <div className="mb-0.5 text-xs font-medium text-neutral-600">Created</div>
                    <div className="text-xs text-neutral-900">{formatDate(app.created)}</div>
                  </div>
                )}
                {app.lastUpdated && (
                  <div className="rounded-md border border-neutral-200 bg-neutral-50 p-2">
                    <div className="mb-0.5 text-xs font-medium text-neutral-600">Last updated</div>
                    <div className="text-xs text-neutral-900">{formatDate(app.lastUpdated)}</div>
                  </div>
                )}
              </div>
              <OpenInOktaLink
                oktaOrigin={DEMO_ORIGIN}
                target={{ type: 'app', id: app.id, name: app.name }}
              />
            </div>
          </div>
        </div>
      }
    >
      {/* `relative` scopes the overlay to the header, so a click inside the
          open panel does not close it. */}
      <div className="relative flex items-start gap-3">
        <StretchedButton
          label={expanded ? 'Hide details' : 'Show details'}
          describedBy={labelId}
          onClick={toggle}
        />
        {/* No leading icon: the Apps list row does not carry one, and the
            guide's job is the row the panel draws. */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span
                id={labelId}
                className="block truncate text-sm font-semibold text-neutral-900 transition-colors duration-(--dur-instant) group-hover/item:text-primary-text"
              >
                {label}
              </span>
              <div className="mt-1.5 flex flex-wrap items-center gap-(--sp-inline)">
                {app.status && <Badge variant={appStatusVariant(app.status)}>{app.status}</Badge>}
                {app.signOnMode && <Badge variant="neutral">{app.signOnMode}</Badge>}
              </div>
            </div>
            <IconButton
              label={expanded ? `Collapse ${label}` : `Expand ${label}`}
              onClick={toggle}
              variant="ghost"
              size="md"
              expanded={expanded}
              controls={detailsId}
              // Above the overlay, or the overlay takes the click.
              className="relative z-10 shrink-0"
            >
              <Icon
                type="chevron-right"
                size="sm"
                className={`transition-transform duration-(--dur-instant) ${expanded ? 'rotate-90' : ''}`}
              />
            </IconButton>
          </div>
          {/* The panel's own meta line: the app key, then when Okta created
              the instance, both on one wrapping row. */}
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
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
};
