/**
 * @module docsite/internals/OverviewRow
 * @description One module on a folder overview: name, first sentence, counts, and its glance table on expand.
 * @see docs/docs-site.md
 */
import React from 'react';
import { IconButton, ListRow } from '../../sidepanel/components/shared';
import Icon from '../../sidepanel/components/shared/Icon';
import DocLink from './DocLink';
import GlanceTable from './GlanceTable';
import { countLine } from './labels';
import Prose from './Prose';
import type { OverviewRow as Row } from './types';

export interface OverviewRowProps {
  row: Row;
  open: boolean;
  onToggle: () => void;
  showInternal: boolean;
}

/** A row in the folder overview. Expanding shows the module's "At a glance" table in place. */
const OverviewRow: React.FC<OverviewRowProps> = ({ row, open, onToggle, showInternal }) => {
  const regionId = `${row.id}-glance`;
  const counts = countLine(row.counts);
  return (
    <ListRow
      as="li"
      body={
        open ? (
          <div
            id={regionId}
            className="border-t border-neutral-100 px-(--sp-row-x) pt-1 pb-(--sp-row-y)"
          >
            <GlanceTable rows={row.glance ?? []} showInternal={showInternal} />
          </div>
        ) : undefined
      }
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <IconButton
          label={open ? `Hide ${row.name} at a glance` : `Show ${row.name} at a glance`}
          onClick={onToggle}
          expanded={open}
          controls={regionId}
          size="sm"
          variant="subtle"
        >
          <Icon type={open ? 'chevron-down' : 'chevron-right'} size="sm" />
        </IconButton>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <DocLink
              href={row.href}
              className="font-mono text-sm text-primary-text no-underline [overflow-wrap:anywhere] hover:underline"
            >
              {row.name}
            </DocLink>
            {counts && <span className="text-xs text-neutral-600 tabular-nums">{counts}</span>}
          </div>
          <Prose size="sm" className="mt-0.5">
            {row.summary}
          </Prose>
        </div>
      </div>
    </ListRow>
  );
};

export default OverviewRow;
