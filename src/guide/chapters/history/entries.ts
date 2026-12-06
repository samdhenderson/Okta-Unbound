/**
 * @module guide/chapters/history/entries
 * @description The fixture History entries the chapter shows: three writes about the demo org's hero engineer.
 * @see docs/guide.md
 */
import type { CapturedAttribute, UndoAction, UndoActionMetadata } from '../../../shared/undoTypes';
import { DEMO_COMPARISON_PAIR, demoUsersById } from '../../../sidepanel/demo/users';
import { DEMO_HERO_GROUP_ID, currentGroupsById } from '../../../sidepanel/demo/snapshot';

/** The person every entry is about: the demo org's hero engineer. */
const amara = demoUsersById.get(DEMO_COMPARISON_PAIR.left)!;
const amaraName = `${amara.profile.firstName} ${amara.profile.lastName}`;

/** The hero group, the one the demo org is built around. */
const heroGroup = currentGroupsById().get(DEMO_HERO_GROUP_ID)!;
const heroGroupName = heroGroup.profile?.name ?? 'Engineering - All';

/** Minutes back from load, so the list reads newest first on every visit. */
const minutesAgo = (minutes: number): number => Date.now() - minutes * 60 * 1000;

const entry = (
  id: string,
  minutes: number,
  description: string,
  metadata: UndoActionMetadata,
): UndoAction => ({
  id,
  type: metadata.type,
  timestamp: minutesAgo(minutes),
  description,
  status: 'completed',
  metadata,
});

const captured = (name: string, before: string, after: string): CapturedAttribute => ({
  name,
  label: name,
  beforeDisplay: before,
  beforeRaw: before,
  afterDisplay: after,
  restorable: true,
});

/** Two minutes ago you added her to the hero group by hand. */
const addition = entry('action_add', 2, `Added ${amaraName} to ${heroGroupName}`, {
  type: 'ADD_USER_TO_GROUP',
  userId: amara.id,
  userEmail: amara.profile.email,
  userName: amaraName,
  groupId: heroGroup.id,
  groupName: heroGroupName,
});

/** Nine minutes ago you took her out of a second group. */
const removal = entry('action_remove', 9, `Removed ${amaraName} from Incident Commanders`, {
  type: 'REMOVE_USER_FROM_GROUP',
  userId: amara.id,
  userEmail: amara.profile.email,
  userName: amaraName,
  groupId: '00gFAKE00000000000102',
  groupName: 'Incident Commanders',
});

/** A profile write with both prior values captured: the one entry that can be undone. */
export const profileWrite = entry(
  'action_profile',
  14,
  `Updated department, title on ${amaraName}`,
  {
    type: 'UPDATE_USER_PROFILE',
    userId: amara.id,
    userLogin: amara.profile.login,
    userName: amaraName,
    changes: [
      captured('department', 'Platform', 'Engineering'),
      captured('title', 'Senior Engineer', 'Staff Engineer'),
    ],
  },
);

export const entries = [addition, removal, profileWrite];
