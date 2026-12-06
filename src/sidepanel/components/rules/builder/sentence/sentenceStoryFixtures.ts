/**
 * @module sidepanel/components/rules/builder/sentence/sentenceStoryFixtures
 * @description Fake data for the sentence editor's stories: the expression editor's profile
 * and groups, widened with the attributes the story scenarios read (login, roles, userType,
 * nickName), and an app user's `appuser.*` attributes for the profile-mapping surface.
 *
 * @remarks
 * - Every id is a `…FAKE…` placeholder.
 */
import type { SuggestAttribute } from '../../../../../shared/rules/builder/suggest';
import type { AttributeTypeLookup } from '../../../../../shared/rules/builder/tree/types';
import type { GroupNameResolver } from '../../../shared';
import type { GroupHit } from '../../RuleTargetPicker';
import type { AttributeOptions } from './attributeChoices';
import { STORY_GROUPS } from './sentenceShapeFixtures';

const USER: readonly SuggestAttribute[] = [
  { name: 'firstName', type: 'string', title: 'First name' },
  { name: 'lastName', type: 'string', title: 'Last name' },
  { name: 'nickName', type: 'string', title: 'Nickname' },
  { name: 'login', type: 'string', title: 'Username' },
  { name: 'email', type: 'string', title: 'Primary email' },
  { name: 'department', type: 'string', title: 'Department' },
  { name: 'title', type: 'string', title: 'Title' },
  { name: 'userType', type: 'string', title: 'User type' },
  { name: 'countryCode', type: 'string', title: 'Country code' },
  { name: 'employeeNumber', type: 'integer', title: 'Employee number' },
  { name: 'isContractor', type: 'boolean', title: 'Contractor' },
  { name: 'roles', type: 'array', title: 'Roles' },
  { name: 'costCenters', type: 'array', title: 'Cost centers' },
];

const APPUSER: readonly SuggestAttribute[] = [
  { name: 'username', type: 'string', title: 'Username' },
  { name: 'displayName', type: 'string', title: 'Display name' },
  { name: 'department', type: 'string', title: 'Department' },
];

/** The attribute pickers' list: the user's profile, and an app user's. */
export const SENTENCE_ATTRIBUTES: AttributeOptions = { user: USER, appuser: APPUSER };

const TYPES: Readonly<Record<string, 'string' | 'number' | 'boolean' | 'array'>> = {
  firstName: 'string',
  lastName: 'string',
  nickName: 'string',
  login: 'string',
  email: 'string',
  department: 'string',
  title: 'string',
  userType: 'string',
  countryCode: 'string',
  employeeNumber: 'number',
  isContractor: 'boolean',
  roles: 'array',
  costCenters: 'array',
  username: 'string',
  displayName: 'string',
};

/** The fake schema's types for `user.*` and `appuser.*`. */
export const sentenceTypes: AttributeTypeLookup = (source, path) =>
  (source === 'user' || source === 'appuser') && Object.prototype.hasOwnProperty.call(TYPES, path)
    ? TYPES[path]
    : undefined;

/** A group search over the fake org's groups, by name. */
export const searchSentenceGroups = async (query: string): Promise<GroupHit[]> =>
  STORY_GROUPS.filter((group) => group.name.toLowerCase().includes(query.toLowerCase()));

/**
 * Names the fake org's groups. `00gFAKE0000000000009` is deliberately not
 * among them: the one id a story leaves unresolved.
 */
export const resolveSentenceGroup: GroupNameResolver = (id) =>
  STORY_GROUPS.find((group) => group.id === id)?.name;
