/**
 * @module content/userHandlers
 * @description Reads the user on the current Okta user page: ID, name, email and
 * status. The content script answers the side panel's `getUserInfo` message with it.
 *
 * @remarks
 * - The API is read first. The name falls back to the page when the API read fails
 *   or returns no name. The name is `Unknown` when neither has one.
 * - The API record is zod-validated (`parseOkta`) before any field is read.
 *
 * @see docs/architecture.md
 */

import type { MessageResponse, UserInfo, UserStatus } from '../shared/types';
import { createLogger } from '../shared/utils/logger';
import { oktaUserSchema, parseOkta } from '../shared/schemas/okta';
import { extractUserIdFromUrl, extractUserNameFromPage } from './pageContext';
import { handleMakeApiRequest } from './apiRequest';

const log = createLogger('Content');

/**
 * Resolve the current page's user ID, display name, email, and status.
 *
 * Prefers zod-validated API data, falling back to page scraping for the name.
 *
 * @returns A response carrying {@link UserInfo}, or an error when the page is not a
 * user page or reading the page fails.
 */
export async function handleGetUserInfo(): Promise<MessageResponse<UserInfo>> {
  log.debug('Processing getUserInfo request');

  try {
    const url = window.location.href;
    log.debug('Current page location', { path: window.location.pathname });

    const userId = extractUserIdFromUrl(url);
    log.debug('Extracted userId', { userId });

    if (!userId) {
      return {
        success: false,
        error: 'Not on a user page. Please navigate to a specific user page.',
      };
    }

    let userName: string | undefined;
    let userEmail: string | undefined;
    let userStatus: UserStatus | undefined;

    log.debug('Fetching user details from API');
    try {
      const response = await handleMakeApiRequest(
        `/api/v1/users/${encodeURIComponent(userId)}`,
        'GET',
      );
      if (response.success) {
        const user = parseOkta(oktaUserSchema, response.data, 'GET /api/v1/users/{id}');
        const profile = user.profile;
        userName = `${profile.firstName || ''} ${profile.lastName || ''}`.trim();
        userEmail = profile.email;
        userStatus = user.status;
        log.debug('Fetched user details from API', {
          hasName: Boolean(userName),
          hasEmail: Boolean(userEmail),
          userStatus,
        });
      }
    } catch {
      // Throws: handleMakeApiRequest and parseOkta; its message can echo Okta field values. Fixed string only.
      log.warn('Failed to fetch user details from API');
    }

    if (!userName) {
      userName = extractUserNameFromPage() || undefined;
      log.debug('Extracted userName from page (fallback)', { found: Boolean(userName) });
    }

    const result: UserInfo = {
      userId,
      userName: userName || 'Unknown',
      userEmail,
      userStatus,
    };

    log.debug('getUserInfo result', {
      userId: result.userId,
      hasName: result.userName !== 'Unknown',
      hasEmail: Boolean(result.userEmail),
      userStatus: result.userStatus,
    });
    return {
      success: true,
      data: result,
    };
  } catch (error) {
    // Throws: page extraction, plus the user read already caught above; no Okta text reaches here. Fixed string only.
    log.error('getUserInfo error');
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
