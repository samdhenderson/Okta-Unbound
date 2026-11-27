/**
 * @module sidepanel/components/apps/detail/useAppDetail
 * @description Everything the app detail rung reads on open, held by the Apps
 * tab rather than by the rung: the header's facts and the Access pane share
 * these reads, and the header is the tab's.
 *
 * Opening an app spends, at most:
 *
 * - **0 requests** for the Access answer when the org snapshot walked the app's
 *   group assignments; otherwise one per 200 assigned groups.
 * - **1 request** for the signing certificate, on an app with a signing key.
 *
 * *Count people* (one request per 200 people) runs only when asked. Every read
 * waits on the tab being visible, and a cached answer is served first.
 */
import { useCallback, useMemo } from 'react';
import { cacheKeys, TTL_LONG } from '../../../cache/keys';
import { invalidateAppDetail } from '../../../cache/rungInvalidation';
import { extractAppSigningKid, type OktaAppListItem } from '../../../../shared/schemas/okta';
import type { EntityIdentityDescriptor } from '../../shared/identityDescriptor';
import type { useOktaApi } from '../../../hooks/useOktaApi';
import type { AppSigningKey } from '../../../hooks/useOktaApi/appDetailOperations';
import { appIdentity } from './appIdentity';
import {
  certificateExpiry,
  hasSigningCertificate,
  type CertificateExpiry,
} from './certificateExpiry';
import { useAppAccess, type UseAppAccessResult } from './useAppAccess';
import { useAppRead } from './useAppRead';
import { usePeopleCount, type UsePeopleCountResult } from './usePeopleCount';

/** The reads this hook issues — a slice of the `useOktaApi` facade. */
export type AppDetailApi = Pick<
  ReturnType<typeof useOktaApi>,
  'listAppGroupAssignments' | 'getAppSigningKeys' | 'countAppAssignmentScopes'
>;

/** The signing keys as read, with the time Okta answered. */
interface ReadSigningKeys {
  keys: AppSigningKey[];
  readAt: number;
}

/** Options for {@link useAppDetail}. */
export interface UseAppDetailOptions {
  /** The app whose rung is open; `undefined` at the list root, where nothing is read. */
  app: OktaAppListItem | undefined;
  oktaOrigin: string | null | undefined;
  targetTabId: number | null;
  /** Whether the Apps tab is the visible one. */
  isActive: boolean;
  api: AppDetailApi;
}

/** What {@link useAppDetail} exposes. */
export interface UseAppDetailResult {
  /** The header's descriptor; `undefined` at the list root. */
  identity?: EntityIdentityDescriptor;
  access: UseAppAccessResult;
  people: UsePeopleCountResult;
  /** Drop the rung's cached reads and read again. */
  refresh: () => void;
}

/**
 * Hold the open app's reads.
 *
 * @param options - See {@link UseAppDetailOptions}.
 */
export function useAppDetail({
  app,
  oktaOrigin,
  targetTabId,
  isActive,
  api,
}: UseAppDetailOptions): UseAppDetailResult {
  const appId = app?.id;
  const connected = targetTabId !== null;

  const people = usePeopleCount({
    appId,
    countAppAssignmentScopes: api.countAppAssignmentScopes,
    canRun: connected,
  });
  const individualCount = people.state.kind === 'done' ? people.state.counts.individual : undefined;

  const access = useAppAccess({
    appId,
    oktaOrigin,
    targetTabId,
    isActive,
    listAppGroupAssignments: api.listAppGroupAssignments,
    individualCount,
  });

  const signingKid = app ? extractAppSigningKid(app) : undefined;
  const signs = app ? hasSigningCertificate(signingKid, app.signOnMode) : false;
  const keys = useAppRead<ReadSigningKeys>({
    // No signing key id means nothing to match: the fact is "not reported"
    // without spending the request.
    cacheKey: appId && signingKid ? cacheKeys.appSigningKeys(appId) : null,
    // The read stamps its own time, so the days left are counted from when Okta
    // answered rather than from a clock read during render.
    read: () =>
      api
        .getAppSigningKeys(appId ?? '')
        .then((outcome) =>
          outcome.outcome === 'read'
            ? { outcome: 'read' as const, value: { keys: outcome.value, readAt: Date.now() } }
            : outcome,
        ),
    ready: isActive && connected,
    ttl: TTL_LONG,
  });

  const keyState = keys.state;
  const certificate = useMemo<CertificateExpiry | undefined>(() => {
    if (!signs) return undefined;
    if (signingKid === undefined) return { kind: 'not-reported' };
    // A refused or failed key read leaves the fact absent: Okta did not say the
    // date is missing, the panel could not ask.
    return keyState.kind === 'read'
      ? certificateExpiry(keyState.value.keys, signingKid, keyState.value.readAt)
      : undefined;
  }, [signs, signingKid, keyState]);

  const groupCount = access.groupCount;
  const identity = useMemo(
    () => (app ? appIdentity(app, { groupCount, individualCount, certificate }) : undefined),
    [app, groupCount, individualCount, certificate],
  );

  const { reload: reloadAccess } = access;
  const { reload: reloadKeys } = keys;
  const { reset: resetPeople } = people;
  const refresh = useCallback(() => {
    if (!appId) return;
    invalidateAppDetail(appId);
    resetPeople();
    reloadAccess();
    if (signingKid) reloadKeys();
  }, [appId, resetPeople, reloadAccess, reloadKeys, signingKid]);

  return { identity, access, people, refresh };
}
