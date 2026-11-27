/**
 * @module test/factories/exportFilter
 * @description Condition-builder fields of every value type, for the filter
 * compile and parse suites. The citations are placeholders: these suites test
 * the compiler, not any endpoint's documented support.
 */
import type { FilterField } from '@/sidepanel/export/types';

const CITE = 'test citation';

/** An enum field with an `eq`. */
export const statusField: FilterField = {
  path: 'status',
  label: 'Status',
  type: 'enum',
  operators: { eq: CITE },
  values: [
    { value: 'ACTIVE', label: 'Active' },
    { value: 'STAGED', label: 'Staged' },
  ],
};

/** A string field with `eq`, `sw` and `co`. */
export const loginField: FilterField = {
  path: 'profile.login',
  label: 'Login',
  type: 'string',
  operators: { eq: CITE, sw: CITE, co: CITE },
};

/** A string field with `eq` only. */
export const departmentField: FilterField = {
  path: 'profile.department',
  label: 'Department',
  type: 'string',
  operators: { eq: CITE },
};

/** A date field with `lt`. */
export const createdField: FilterField = {
  path: 'created',
  label: 'Created',
  type: 'date',
  operators: { lt: CITE },
};

/** A date field with `gt`. */
export const updatedField: FilterField = {
  path: 'lastUpdated',
  label: 'Last updated',
  type: 'date',
  operators: { gt: CITE },
};

/** A number field with `eq`. */
export const levelField: FilterField = {
  path: 'profile.level',
  label: 'Level',
  type: 'number',
  operators: { eq: CITE },
};

/** A boolean field with `eq`. */
export const contractorField: FilterField = {
  path: 'profile.contractor',
  label: 'Contractor',
  type: 'boolean',
  operators: { eq: CITE },
  values: [
    { value: 'true', label: 'true' },
    { value: 'false', label: 'false' },
  ],
};

/** Every fixture field. */
export const FILTER_FIELDS: FilterField[] = [
  statusField,
  loginField,
  departmentField,
  createdField,
  updatedField,
  levelField,
  contractorField,
];
