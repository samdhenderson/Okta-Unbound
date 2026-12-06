/**
 * @module content/groupHandlers
 * @description Resolves the current page's group ID and name by trying the URL, then the
 * DOM, then the API.
 *
 * @remarks
 * - Network calls route through `content/apiRequest`, and Okta responses are zod-validated
 *   at the boundary.
 *
 * @see docs/architecture.md
 */

import type { MessageResponse, GroupInfo } from '../shared/types';
import { createLogger } from '../shared/utils/logger';
import { oktaGroupSchema, parseOkta } from '../shared/schemas/okta';
import { extractGroupIdFromUrl, extractGroupNameFromPage } from './pageContext';
import { handleMakeApiRequest } from './apiRequest';

const log = createLogger('Content');

/**
 * Resolve the current page's group ID and name.
 *
 * The name is taken from the DOM when present, otherwise fetched from the API
 * (zod-validated), otherwise reported as `Unknown`.
 *
 * @returns A response carrying {@link GroupInfo}, or an error when not on a group page.
 */
export async function handleGetGroupInfo(): Promise<MessageResponse<GroupInfo>> {
  log.debug('Processing getGroupInfo request');

  try {
    const url = window.location.href;
    log.debug('Current page location', { path: window.location.pathname });

    const groupId = extractGroupIdFromUrl(url);
    log.debug('Extracted groupId', { groupId });

    if (!groupId) {
      return {
        success: false,
        error: 'Not on a group page. Please navigate to a specific group page.',
      };
    }

    let groupName = extractGroupNameFromPage();
    log.debug('Extracted groupName from page', { found: Boolean(groupName) });

    if (!groupName) {
      log.debug('Fetching group name from API');
      try {
        const response = await handleMakeApiRequest(
          `/api/v1/groups/${encodeURIComponent(groupId)}`,
          'GET',
        );
        if (response.success) {
          const group = parseOkta(oktaGroupSchema, response.data, 'GET /api/v1/groups/{id}');
          groupName = group.profile.name;
          log.debug('Fetched groupName from API', { found: Boolean(groupName) });
        }
      } catch {
        // Throws: handleMakeApiRequest and parseOkta; its message can echo Okta field values. Fixed string only.
        log.warn('Failed to fetch group name from API');
      }
    }

    const result: GroupInfo = {
      groupId,
      groupName: groupName || 'Unknown',
    };

    log.debug('getGroupInfo result', {
      groupId: result.groupId,
      hasName: result.groupName !== 'Unknown',
    });
    return {
      success: true,
      data: result,
    };
  } catch (error) {
    // Throws: page extraction, plus the group read already caught above; no Okta text reaches here. Fixed string only.
    log.error('getGroupInfo error');
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
