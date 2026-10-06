/**
 * @module sidepanel/components/rules/builder/sentence/sentenceShapeFixtures
 * @description Fake data for the sentence editor's stories: a user profile's
 * attributes and their types, a group search over fake groups, and a name
 * resolver for their ids. Every id is a `…FAKE…` placeholder.
 */
import type { SuggestAttribute } from '../../../../../shared/rules/builder/suggest';
import type { AttributeTypeLookup } from '../../../../../shared/rules/builder/tree/types';
import type { GroupNameResolver } from '../../../shared';
import type { GroupHit } from '../../RuleTargetPicker';
import type { AttributeOptions } from './attributeChoices';

/** The fake profile's attributes. */
const USER_ATTRIBUTES: readonly SuggestAttribute[] = [
  { name: 'firstName', type: 'string', title: 'First name' },
  { name: 'lastName', type: 'string', title: 'Last name' },
  { name: 'department', type: 'string', title: 'Department' },
  { name: 'title', type: 'string', title: 'Title' },
  { name: 'email', type: 'string', title: 'Primary email' },
  { name: 'countryCode', type: 'string', title: 'Country code' },
  { name: 'employeeNumber', type: 'integer', title: 'Employee number' },
  { name: 'isContractor', type: 'boolean', title: 'Contractor' },
  { name: 'costCenters', type: 'array', title: 'Cost centers' },
];

/** The attribute picker's list. */
export const STORY_ATTRIBUTES: AttributeOptions = { user: USER_ATTRIBUTES };

const TYPES: Readonly<Record<string, 'string' | 'number' | 'boolean' | 'array'>> = {
  firstName: 'string',
  lastName: 'string',
  department: 'string',
  title: 'string',
  email: 'string',
  countryCode: 'string',
  employeeNumber: 'number',
  isContractor: 'boolean',
  costCenters: 'array',
};

/** The fake schema's attribute types. */
export const storyTypes: AttributeTypeLookup = (source, path) =>
  source === 'user' && Object.prototype.hasOwnProperty.call(TYPES, path) ? TYPES[path] : undefined;

/** The fake org's groups. */
export const STORY_GROUPS: readonly GroupHit[] = [
  { id: '00gFAKE0000000000001', name: 'Sales', type: 'OKTA_GROUP' },
  { id: '00gFAKE0000000000002', name: 'Sales Engineering', type: 'OKTA_GROUP' },
  { id: '00gFAKE0000000000003', name: 'Support', type: 'OKTA_GROUP' },
  { id: '00gFAKE0000000000004', name: 'Doctors', type: 'OKTA_GROUP' },
  { id: '00gFAKE0000000000005', name: 'Dermatology staff', type: 'OKTA_GROUP' },
];

/** A group search over {@link STORY_GROUPS}, by name. */
export const searchStoryGroups = async (query: string): Promise<GroupHit[]> =>
  STORY_GROUPS.filter((group) => group.name.toLowerCase().includes(query.toLowerCase()));

/** Names the ids in {@link STORY_GROUPS}. */
export const resolveStoryGroup: GroupNameResolver = (id) =>
  STORY_GROUPS.find((group) => group.id === id)?.name;
