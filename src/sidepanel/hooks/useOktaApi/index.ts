/**
 * @module sidepanel/hooks/useOktaApi/index
 * @description Public barrel for the module-per-concern Okta API client.
 *
 * @remarks
 * - The consuming `useOktaApi` hook wires a single `CoreApi` (see {@link createCoreApi})
 *   through these factories to assemble the flat operations object the UI calls.
 * - Each factory owns one concern: members, cleanup, discovery, users, export, and so on.
 *
 * @see docs/architecture.md
 */

export * from './types';
export { createCoreApi } from './core';
export { createGroupMemberOperations } from './groupMembers';
export { createGroupCleanupOperations } from './groupCleanup';
export { createGroupBulkOperations } from './groupBulkOps';
export { createGroupDiscoveryOperations } from './groupDiscovery';
export { createUserOperations } from './userOperations';
export { createProfileOperations } from './profileOperations';
export { createAppOperations } from './appOperations';
export { createPolicyOperations, OKTA_POLICY_TYPES, type OktaPolicyType } from './policyOperations';
export { createExportEngineOperations } from './exportEngine';
export { createGroupAnalysisOperations } from './groupAnalysis';
export { createRuleImpactOperations } from './ruleImpact';
export { createRuleWriteOperations } from './ruleWrites';
export { parseNextLink, deepMergeProfiles } from './utilities';
