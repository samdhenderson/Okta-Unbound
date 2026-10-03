/**
 * @module sidepanel/hooks/useOktaPageContext
 * @description The side panel's **single** live page-context engine: detects whether
 * the active Okta tab is a group / user / app / policy / admin page.
 *
 * A thin wrapper over `useOktaTabContext` that probes the content script for all
 * four entity kinds at once and exposes whichever one matched.
 *
 * This is the panel's **one** always-on `useOktaTabContext` instance: `App`
 * calls it once and {@link useGroupContext} is a pure selector over its result,
 * so the masthead and the feature tabs cannot disagree about which page the
 * browser is on.
 *
 * The two outcome fields stay separate. `connectionStatus` says whether the
 * probe succeeded; `pageType` says what the page is and is meaningful only while
 * `connectionStatus === 'connected'`. A failed probe reports `'unknown'`, never
 * `'admin'` — that is the successful answer "an admin page with no entity".
 */

import { useCallback } from 'react';
import type { AppInfo, GroupInfo, UserInfo, PolicyInfo } from '../../shared/types';
import {
  useOktaTabContext,
  type ConnectionStatus,
  type EntityLoadContext,
} from './useOktaTabContext';

/** Kind of Okta page the side panel detects for the active tab. */
export type PageType = 'group' | 'user' | 'app' | 'policy' | 'admin' | 'unknown';

/** The entity state the page-context hook detects for the active Okta tab. */
interface PageDetection {
  pageType: PageType;
  groupInfo: GroupInfo | null;
  userInfo: UserInfo | null;
  appInfo: AppInfo | null;
  policyInfo: PolicyInfo | null;
}

/** Detected page entity merged with the shared tab-context connection state. */
export interface OktaPageContext extends PageDetection {
  connectionStatus: ConnectionStatus;
  targetTabId: number | null;
  error: string | null;
  isLoading: boolean;
  refetch: () => Promise<void>;
  oktaOrigin: string | null;
  /** See {@link OktaTabContext.resyncPending}. */
  resyncPending: boolean;
}

/** No entity detected — the base every positive detection overrides one field of. */
const NO_ENTITY = { groupInfo: null, userInfo: null, appInfo: null, policyInfo: null } as const;

// Stable references (used as effect deps inside the base hook).
const UNKNOWN: PageDetection = { pageType: 'unknown', ...NO_ENTITY };
const ADMIN: PageDetection = { pageType: 'admin', ...NO_ENTITY };

/**
 * Detects which kind of Okta entity page (group / user / app / policy) the active
 * tab is on by probing the content script for all four in parallel. Falls back to
 * `admin` when none match **and the probe succeeded**.
 *
 * @param enabled - When `false`, live re-detection on navigation is suspended and
 *   a resync is deferred until re-enabled while the panel is visible. Defaults to
 *   `true`, which is what `App` uses; nothing in the panel passes `false`. It is
 *   not gated on any tab — the panel top renders above every one of them — and the
 *   single engine also carries connection health, so freezing it would freeze the
 *   health readout with it.
 * @returns The detected `pageType` with the corresponding `groupInfo` /
 *   `userInfo` / `appInfo` / `policyInfo` (the others `null`), plus shared
 *   connection state. `pageType` is only meaningful while
 *   `connectionStatus === 'connected'`.
 */
export function useOktaPageContext(enabled = true): OktaPageContext {
  const loadEntity = useCallback(
    async ({ sendToTab }: EntityLoadContext): Promise<PageDetection> => {
      const [groupResponse, userResponse, appResponse, policyResponse] = await Promise.all([
        sendToTab<GroupInfo>('getGroupInfo'),
        sendToTab<UserInfo>('getUserInfo'),
        sendToTab<AppInfo>('getAppInfo'),
        sendToTab<PolicyInfo>('getPolicyInfo'),
      ]);

      if (groupResponse.success && groupResponse.data) {
        return { ...NO_ENTITY, pageType: 'group', groupInfo: groupResponse.data };
      }
      if (userResponse.success && userResponse.data) {
        return { ...NO_ENTITY, pageType: 'user', userInfo: userResponse.data };
      }
      if (appResponse.success && appResponse.data) {
        return { ...NO_ENTITY, pageType: 'app', appInfo: appResponse.data };
      }
      if (policyResponse.success && policyResponse.data) {
        return { ...NO_ENTITY, pageType: 'policy', policyInfo: policyResponse.data };
      }
      return ADMIN;
    },
    [],
  );

  const { data, ...rest } = useOktaTabContext<PageDetection>({
    scope: 'useOktaPageContext',
    initialData: UNKNOWN,
    // A probe that never landed knows nothing about the page, so it reports
    // `unknown`. `admin` is the *successful* answer "an admin console page
    // carrying no entity" and must not stand in for a dead content script.
    commsFailedData: UNKNOWN,
    loadEntity,
    enabled,
  });

  return { ...data, ...rest };
}
