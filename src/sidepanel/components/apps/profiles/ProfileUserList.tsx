/**
 * @module sidepanel/components/apps/profiles/ProfileUserList
 * @description The people a Profiles section names: the first few, then
 * *Show all N users* in place.
 *
 * A dense list inside one bordered container (`divide-y`, `docs/component-primitives.md`),
 * because it sits inside a row that already owns the card chrome. A person the
 * scan has no name for shows their id in mono — never dressed up as a name.
 * Names and emails are **PII**: rendered, never logged.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { TextLink } from '../../shared';
import { pluralize } from '@/shared/utils/plural';
import { personName, type ProfileUser } from './profilesModel';

/** How many people show before *Show all*. */
export const USER_PREVIEW_COUNT = 3;

/** Props for {@link ProfileUserList}. */
export interface ProfileUserListProps {
  /** The people, in the order the section ranks them. */
  users: readonly ProfileUser[];
  /** Accessible name for the list — *Users Sales EMEA fits*. */
  label: string;
  /** One trailing note per person — a diff line. Omitted, the row is name and email. */
  detail?: (user: ProfileUser) => React.ReactNode;
}

/** One person: name and email, or the id when the scan has no name. */
const PersonLine: React.FC<{ user: ProfileUser }> = ({ user }) => {
  const name = personName(user.person);
  if (!name) return <span className="font-mono text-xs text-neutral-500">{user.id}</span>;
  return (
    <>
      <span className="block truncate text-sm font-semibold text-neutral-900">{name}</span>
      {user.person?.email && (
        <span className="block truncate text-xs text-neutral-600">{user.person.email}</span>
      )}
    </>
  );
};

/**
 * The first {@link USER_PREVIEW_COUNT} people, then the rest on request.
 *
 * @param props - See {@link ProfileUserListProps}.
 */
const ProfileUserList: React.FC<ProfileUserListProps> = ({ users, label, detail }) => {
  const [all, setAll] = useState(false);
  const listId = useId();
  const shown = all ? users : users.slice(0, USER_PREVIEW_COUNT);
  const hidden = users.length - shown.length;

  // *Show all* unmounts itself, so focus moves to the list it opened rather
  // than falling to the page.
  const listRef = useRef<React.ComponentRef<'ul'>>(null);
  useEffect(() => {
    if (all) listRef.current?.focus();
  }, [all]);

  return (
    <div className="space-y-(--sp-field)">
      <ul
        ref={listRef}
        id={listId}
        tabIndex={-1}
        aria-label={label}
        className="divide-y divide-neutral-100 rounded-md border border-neutral-200 bg-white"
      >
        {shown.map((user) => (
          <li key={user.id} className="min-w-0 px-(--sp-row-x) py-(--sp-row-y)">
            <PersonLine user={user} />
            {detail?.(user)}
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <TextLink size="sm" onClick={() => setAll(true)} controls={listId}>
          Show all {pluralize(users.length, 'user')}
        </TextLink>
      )}
    </div>
  );
};

export default ProfileUserList;
