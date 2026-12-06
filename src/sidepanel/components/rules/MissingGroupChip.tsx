/**
 * @module sidepanel/components/rules/MissingGroupChip
 * @description A rule target id the org has no group for, such as a rule assigning users
 * into a group that was deleted.
 *
 * @remarks
 * - Distinct from the id-only mode of {@link EntityLink}. That
 *   mode says the view has not learned the name. This chip says there is nothing left to
 *   name.
 * - Rendered only when the group walk finished, so it is a proven answer and takes a
 *   warning's weight.
 */
import React from 'react';
import { CopyableId } from '../shared';
import Icon from '../shared/Icon';

/** Props for {@link MissingGroupChip}. */
export interface MissingGroupChipProps {
  /** The id the rule still lists. */
  groupId: string;
}

/** The chip for a rule target with no group behind it. */
const MissingGroupChip: React.FC<MissingGroupChipProps> = ({ groupId }) => (
  <span
    className="inline-flex max-w-full items-center gap-1 rounded-md border border-warning bg-warning-light px-2 py-0.5 text-xs"
    title="No group in this org has this id. The rule still lists it, and adds nobody to it."
  >
    <Icon type="alert" size="xs" className="shrink-0 text-warning-text" />
    <span className="shrink-0 text-warning-text">Group no longer exists</span>
    <CopyableId value={groupId} label={`Copy group id ${groupId}`} />
  </span>
);

export default MissingGroupChip;
