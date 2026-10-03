/**
 * @module sidepanel/hooks/ruleInventory
 * @description The org's group-rule inventory for Home's Ask engines, read
 * through the panel's one org-rules source
 * ({@link module:sidepanel/hooks/fetchGroupRulesRequest.loadOrgRules}): the
 * org snapshot when it is current, otherwise one shared walk.
 */
import type { FormattedRule } from '../../shared/types';
import { createLogger } from '../../shared/utils/logger';
import { loadOrgRules } from './fetchGroupRulesRequest';
import type { CoreApi } from './useOktaApi/core';

const log = createLogger('ruleInventory');

/**
 * Obtain the org rule inventory.
 *
 * `null` only when the read genuinely failed — never an empty list standing in
 * for rules that could not be read.
 *
 * @param makeApiRequest - The scheduler-routed request function.
 * @param origin - The connected org origin.
 */
export async function obtainRuleInventory(
  makeApiRequest: CoreApi['makeApiRequest'],
  origin: string | null | undefined,
): Promise<FormattedRule[] | null> {
  try {
    return (await loadOrgRules(makeApiRequest, origin)).rules;
  } catch {
    // A code, not the error's message: that can echo response text.
    log.warn('Could not fetch rules for analysis', { code: 'rules_fetch_failed' });
    return null;
  }
}
