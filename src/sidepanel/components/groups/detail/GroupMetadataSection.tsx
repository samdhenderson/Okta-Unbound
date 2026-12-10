/**
 * @module sidepanel/components/groups/detail/GroupMetadataSection
 * @description The group's own reference facts: description, id, and Okta's timestamps.
 *
 * @remarks
 * - Renders only fields Okta actually returns: description, group id (copyable, since every
 *   API call and rule condition keys off it), `created`, `lastUpdated`, and
 *   `lastMembershipUpdated`.
 * - A missing timestamp renders as "Not reported by Okta" rather than a placeholder date. The
 *   two update clocks add how long ago, which the page header no longer states.
 * - Body-only: it carries no section chrome, because its one caller
 *   {@link module:sidepanel/components/groups/detail/GroupInsightsPane} folds the content
 *   into a `CollapsibleSection` titled "About this group".
 */
import React from 'react';
import { CopyButton } from '../../shared';
import { formatDate, getRelativeTime } from '../../../../shared/utils/dateFormat';

/** Props for {@link GroupMetadataSection}. */
interface GroupMetadataSectionProps {
  /** The group's Okta id. */
  groupId: string;
  /** The group's Okta description, if it has one. */
  description?: string;
  /** When Okta created the group, if the payload carried it. */
  created?: Date;
  /** When Okta last updated the group *profile*, if the payload carried it. */
  lastUpdated?: Date;
  /**
   * When the group's *membership* last changed, if the payload carried it. Absent
   * on a snapshot synced before this field was parsed; it fills in on the next walk.
   */
  lastMembershipUpdated?: Date;
}

/** One label-above-value field. */
const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <div className="text-xs font-medium text-neutral-600">{label}</div>
    <div className="mt-0.5 text-sm text-neutral-900">{children}</div>
  </div>
);

/**
 * A timestamp Okta reported, absolute and, when `recency` is set, how long ago; or that
 * Okta did not report it.
 */
const DateValue: React.FC<{ date?: Date; recency?: boolean }> = ({ date, recency }) => {
  if (!date) return <span className="text-neutral-500 italic">Not reported by Okta</span>;
  const ago = recency ? getRelativeTime(date.toISOString()) : null;
  return (
    <>
      {formatDate(date)}
      {ago && <span className="text-neutral-500"> · {ago}</span>}
    </>
  );
};

/** Renders the group's description and id plus its Okta-reported timestamps. */
const GroupMetadataSection: React.FC<GroupMetadataSectionProps> = ({
  groupId,
  description,
  created,
  lastUpdated,
  lastMembershipUpdated,
}) => (
  <div className="space-y-3">
    <Field label="Description">
      {description?.trim() ? (
        description
      ) : (
        <span className="text-neutral-500 italic">No description in Okta.</span>
      )}
    </Field>

    <Field label="Group ID">
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate font-mono text-xs text-neutral-900">
          {groupId}
        </code>
        <CopyButton label="Copy ID" getText={() => groupId} />
      </div>
    </Field>

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label="Created">
        <DateValue date={created} />
      </Field>
      <Field label="Profile updated">
        <DateValue date={lastUpdated} recency />
      </Field>
      <Field label="Membership changed">
        <DateValue date={lastMembershipUpdated} recency />
      </Field>
    </div>
  </div>
);

export default GroupMetadataSection;
