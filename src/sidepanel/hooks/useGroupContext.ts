/**
 * @module sidepanel/hooks/useGroupContext
 * @description Narrows the panel's single page-context engine to "the group shown in the active
 * browser tab".
 *
 * @remarks
 * - A pure selector over {@link useOktaPageContext}'s result: no probe, no listener, no state of
 *   its own.
 * - `pageType === 'group'` is true exactly when the engine's `getGroupInfo` probe came back with
 *   data.
 */

import { useMemo } from 'react';
import type { GroupInfo } from '../../shared/types';
import type { OktaPageContext } from './useOktaPageContext';
import type { ConnectionStatus } from './useOktaTabContext';

/** Value returned by {@link useGroupContext}. */
interface UseGroupContextReturn {
  /** The group detected in the active tab, or `null` if none/not on a group page. */
  groupInfo: GroupInfo | null;
  /** Connection state to the Okta tab (connecting/connected/failed). */
  connectionStatus: ConnectionStatus;
  /** Tab id of the connected Okta session, or `null`. */
  targetTabId: number | null;
  /** Error message from the last load attempt, or `null`. */
  error: string | null;
  /** True while the group context is being (re)loaded. */
  isLoading: boolean;
  /** Re-run the tab detection and page probe. */
  refetch: () => Promise<void>;
  /** Origin of the connected Okta org (e.g. `https://acme.okta.com`), or `null`. */
  oktaOrigin: string | null;
}

/**
 * Narrows a live page context to its group, if it is on a group page.
 *
 * Takes the engine's result rather than starting one: two engines could disagree
 * about which tab was active. A failed probe yields `pageType: 'unknown'`, which
 * reports as `groupInfo: null` with `connectionStatus: 'error'`.
 *
 * @param page - The panel's single {@link useOktaPageContext} result.
 * @returns The group plus the shared tab-context state; see `UseGroupContextReturn`.
 */
export function useGroupContext(page: OktaPageContext): UseGroupContextReturn {
  const {
    pageType,
    groupInfo,
    connectionStatus,
    targetTabId,
    error,
    isLoading,
    refetch,
    oktaOrigin,
  } = page;

  return useMemo(
    () => ({
      groupInfo: pageType === 'group' ? groupInfo : null,
      connectionStatus,
      targetTabId,
      error,
      isLoading,
      refetch,
      oktaOrigin,
    }),
    [pageType, groupInfo, connectionStatus, targetTabId, error, isLoading, refetch, oktaOrigin],
  );
}
