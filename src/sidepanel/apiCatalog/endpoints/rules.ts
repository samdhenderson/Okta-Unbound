/**
 * @module sidepanel/apiCatalog/endpoints/rules
 * @description The `/api/v1/groups/rules` endpoints: the expressions that decide
 * membership without anyone clicking Add.
 *
 * @remarks
 * - Transcribed from Okta's public API reference. A change there updates this file in the
 *   same commit.
 * - There is no "rules for group X" endpoint. Listing every rule and filtering on its
 *   targets is the only way to answer that, and it is what this app does.
 * - A rule must be INACTIVE before it can be edited. That is why the lifecycle pair sits
 *   next to the update row, not at the end of the family.
 *
 * @see docs/api-explorer.md
 */
import type { CatalogEndpoint } from '../types';

const RULE_ENDPOINTS: readonly CatalogEndpoint[] = [
  {
    id: 'rules.list',
    path: '/api/v1/groups/rules',
    method: 'GET',
    group: 'rules',
    summary: 'Every group rule in the org, with its condition and its target groups.',
    collection: true,
    keywords: ['automation', 'dynamic', 'expression'],
  },
  {
    id: 'rules.create',
    path: '/api/v1/groups/rules',
    method: 'POST',
    group: 'rules',
    summary: 'Create a rule. It is INACTIVE until activated, and matches nobody meanwhile.',
    collection: false,
  },
  {
    id: 'rules.get',
    path: '/api/v1/groups/rules/{ruleId}',
    method: 'GET',
    group: 'rules',
    summary: "One rule's expression, its target groups, and its status.",
    collection: false,
  },
  {
    id: 'rules.update',
    path: '/api/v1/groups/rules/{ruleId}',
    method: 'PUT',
    group: 'rules',
    summary: 'Replace a rule. The rule must be INACTIVE first or the call is refused.',
    collection: false,
  },
  {
    id: 'rules.delete',
    path: '/api/v1/groups/rules/{ruleId}',
    method: 'DELETE',
    group: 'rules',
    summary:
      'Delete a rule. removeUsers=true also removes the users it assigned to groups; default false.',
    collection: false,
  },
  {
    id: 'rules.lifecycle.activate',
    path: '/api/v1/groups/rules/{ruleId}/lifecycle/activate',
    method: 'POST',
    group: 'rules',
    summary: 'Activate a rule. It evaluates against every user in the org on the way in.',
    collection: false,
  },
  {
    id: 'rules.lifecycle.deactivate',
    path: '/api/v1/groups/rules/{ruleId}/lifecycle/deactivate',
    method: 'POST',
    group: 'rules',
    summary:
      'Deactivate a rule. Takes no parameters; Okta does not document the effect on existing members.',
    collection: false,
  },
] as const;

export default RULE_ENDPOINTS;
