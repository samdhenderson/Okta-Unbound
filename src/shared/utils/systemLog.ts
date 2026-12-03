/**
 * @module shared/utils/systemLog
 * @description Facts about Okta's System Log that more than one surface states:
 * the app page's Activity read asks for its window, and Home's task list names it.
 */

/**
 * The System Log's retention window. Okta keeps 90 days and returns nothing
 * older, so the activity query asks for exactly that window.
 */
export const SYSTEM_LOG_RETENTION_DAYS = 90;
