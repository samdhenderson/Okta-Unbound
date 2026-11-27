/**
 * @module sidepanel/components/apps/profiles/GroupName
 * @description A group named as the org snapshot names it, or its id in mono
 * when the snapshot holds no name — never the id dressed up as a name.
 */
import React from 'react';

/** Props for {@link GroupName}. */
export interface GroupNameProps {
  /** The group's id. */
  groupId: string;
  /** Names a group id from the snapshot; `undefined` for one it does not hold. */
  resolveGroupName: (groupId: string) => string | undefined;
}

/**
 * One group's name, or its id.
 *
 * @param props - See {@link GroupNameProps}.
 */
const GroupName: React.FC<GroupNameProps> = ({ groupId, resolveGroupName }) => {
  const name = resolveGroupName(groupId);
  return name ? <>{name}</> : <span className="font-mono text-xs font-normal">{groupId}</span>;
};

export default GroupName;
