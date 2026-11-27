/**
 * @module sidepanel/components/apps/profiles/ClusterList
 * @description Direct assignments grouped by configuration: one row per exact
 * cluster, its shared values, and the people in it.
 *
 * Clusters are **read**, not modelled — every value is what Okta holds — so this
 * is what the pane can still show when no one may be matched to a group.
 */
import React from 'react';
import { ListRow } from '../../shared';
import { pluralize } from '@/shared/utils/plural';
import ProfileUserList from './ProfileUserList';
import type { ClusterRow } from './profilesModel';
import { cellText } from './profilesText';

/** Props for {@link ClusterList}. */
export interface ClusterListProps {
  /** The clusters, largest first. */
  rows: readonly ClusterRow[];
  /** The list's accessible name. */
  label: string;
  /** An attribute's display title. */
  attributeTitle: (name: string) => string;
}

/**
 * The clusters.
 *
 * @param props - See {@link ClusterListProps}.
 */
const ClusterList: React.FC<ClusterListProps> = ({ rows, label, attributeTitle }) => (
  <ul aria-label={label} className="space-y-3">
    {rows.map(({ cluster, users }) => {
      const values = [...cluster.cells]
        .map(([name, cell]) => `${attributeTitle(name)} = ${cellText(cell)}`)
        .join(' · ');
      return (
        <ListRow as="li" key={cluster.signature} density="comfortable">
          <div className="min-w-0 space-y-(--sp-field)">
            <div>
              <p className="text-sm font-semibold text-neutral-900">
                {pluralize(users.length, 'user')}
              </p>
              <p className="text-xs break-words text-neutral-600">{values}</p>
            </div>
            <ProfileUserList users={users} label={`Users holding ${values}`} />
          </div>
        </ListRow>
      );
    })}
  </ul>
);

export default ClusterList;
