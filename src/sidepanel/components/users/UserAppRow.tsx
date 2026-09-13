/**
 * @module sidepanel/components/users/UserAppRow
 * @description One app on the Users tab's Apps pane: which app, how Okta says it was granted, and — once known — which group grants it.
 *
 * Okta reports a single assignment scope per app-user and prefers `USER` when a
 * user is both directly assigned *and* in an assigned group, so the `Direct` badge
 * and a `Through {group}` line are not in tension — the badge says what Okta
 * reported, the line says which group it credited, and a row with both shows both.
 *
 * When no group is known the second line states that absence in italics rather
 * than going blank. The row derives everything from an {@link AppSourceRow} and
 * owns no I/O, so scrolling a long list cannot start work.
 *
 * The row's only activation is the trailing disclosure `IconButton`, so the
 * selection checkbox is hidden at rest, revealed on hover or `:focus-within`,
 * and drawn unconditionally while ticked — otherwise a selection would fade out
 * from under a scrolling reader. No `onToggleSelect` means no checkbox at all.
 */
import React, { useId, useState } from 'react';
import {
  Badge,
  Checkbox,
  EntityLink,
  Eyebrow,
  IconButton,
  ListRow,
  OpenInOktaLink,
  REVEAL_ON_HOVER,
} from '../shared';
import Icon from '../shared/Icon';
import type { AppSourceRow } from './appSourceSummary';

/** Props for {@link UserAppRow}. */
export interface UserAppRowProps {
  /** The row's whole rendered model, derived by `appSourceSummary`. */
  row: AppSourceRow;
  /** Okta origin for the admin-console deep link; the link hides when absent. */
  oktaOrigin?: string | null;
  /**
   * Whether this app sits in the selection basket. A ticked row paints
   * `ListRow state="selected"` and keeps its checkbox visible at rest.
   */
  selected?: boolean;
  /**
   * Tick or untick this app, called with its id. **Omitted means no checkbox is
   * rendered at all** — a surface that assembles no cohort draws no control for one.
   */
  onToggleSelect?: (appId: string) => void;
}

/**
 * One app assignment, with its source disclosure.
 *
 * @param props - See {@link UserAppRowProps}.
 */
const UserAppRow: React.FC<UserAppRowProps> = ({
  row,
  oktaOrigin,
  selected = false,
  onToggleSelect,
}) => {
  const [open, setOpen] = useState(false);
  const detailId = useId();

  const disclosure = (
    // `.disclose` animates grid-template-rows with no JS measurement and holds
    // the panel `inert` while collapsed, so nothing inside is tabbable or
    // announced until it is opened.
    <div id={detailId} className="disclose" data-open={open} inert={!open || undefined}>
      <div>
        <div className="space-y-(--sp-rung) border-t border-neutral-200 px-(--sp-row-x) py-(--sp-row-y)">
          {/* The caveat in full. The row above shows the same sentence truncated
              to one line; this is where it is actually readable. */}
          <p className="text-pretty text-xs text-neutral-600">{row.caveat}</p>

          {row.grantGroupName && (
            <div className="rounded-md border border-neutral-200 bg-canvas p-(--sp-card)">
              <Eyebrow as="div" className="mb-2">
                Granted through
              </Eyebrow>
              <EntityLink type="group" id={row.grantGroupId} name={row.grantGroupName} />
              {row.grantGroupSourceLine && (
                // How that group was itself granted, in the same vocabulary the
                // Groups pane uses — so one group never reads two ways.
                <p className="mt-2 text-xs text-neutral-600">{row.grantGroupSourceLine}</p>
              )}
            </div>
          )}

          <OpenInOktaLink
            oktaOrigin={oktaOrigin}
            target={{ type: 'app', id: row.id, name: row.name }}
          />
        </div>
      </div>
    </div>
  );

  return (
    <ListRow
      as="li"
      density="compact"
      state={selected ? 'selected' : 'default'}
      // The marker `REVEAL_ON_HOVER`'s `group-hover/row` / `group-focus-within/row`
      // variants are scoped to. Without it the checkbox would never fade in.
      className="group/row"
      body={disclosure}
    >
      <div className="flex items-start gap-(--sp-inline)">
        {/*
          Hidden at rest and revealed on hover or keyboard focus — except while
          ticked, when it stays drawn unconditionally, or a pick would vanish out
          from under the reader as they scrolled.
        */}
        {onToggleSelect && (
          <div className={`flex items-center pt-0.5 ${selected ? '' : REVEAL_ON_HOVER}`}>
            <Checkbox
              checked={selected}
              onChange={() => onToggleSelect(row.id)}
              aria-label={`Select ${row.label}`}
            />
          </div>
        )}
        <Icon type="app" size="sm" className="mt-0.5 shrink-0 text-neutral-400" />

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-(--sp-inline)">
            <span className="truncate text-sm font-semibold text-neutral-900">{row.label}</span>
            {row.isPrivileged && (
              <Badge
                variant="warning"
                title="This app grants administrative or infrastructure access."
              >
                Privileged
              </Badge>
            )}
          </div>
          {/* `title` carries the whole sentence, because the non-answer states
              are longer than one line at the 360px floor. */}
          <p
            className={`truncate text-xs text-neutral-600 ${row.sourceKnown ? '' : 'italic'}`}
            title={row.sourceLine}
          >
            {row.sourceLine}
          </p>
        </div>

        {/* The caveat rides on `title` here exactly as it does on
            `AppScopeIndicator`, so `Direct` can never be read as "direct only". */}
        <Badge variant={row.badgeVariant} title={row.caveat} className="shrink-0">
          {row.badgeLabel}
        </Badge>

        <IconButton
          label={open ? `Hide how ${row.label} is granted` : `Show how ${row.label} is granted`}
          variant="ghost"
          size="sm"
          expanded={open}
          controls={detailId}
          className="shrink-0"
          onClick={() => setOpen((v) => !v)}
        >
          <Icon
            type="chevron-right"
            size="sm"
            className={`transition-transform duration-(--dur-quick) ${open ? 'rotate-90' : ''}`}
          />
        </IconButton>
      </div>
    </ListRow>
  );
};

export default UserAppRow;
