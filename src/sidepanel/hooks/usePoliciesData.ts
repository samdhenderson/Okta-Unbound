/**
 * @module sidepanel/hooks/usePoliciesData
 * @description Owns the Auth Policies tab's policy list and its load/cache pipeline.
 *
 * The read-only sibling of {@link module:sidepanel/hooks/useRulesData}: it holds the
 * loaded `ACCESS_POLICY` list, the loading flag and the last-fetch timestamp, and
 * exposes a single stable `loadPolicies(force)` that routes through the scheduler
 * path (side panel → background `ApiScheduler` → content script).
 *
 * Caching is delegated to the session-scoped
 * {@link module:sidepanel/cache/entityCache} under an origin-scoped key, so switching
 * away from the tab and back re-renders the list with no refetch, and concurrent
 * loads coalesce onto one request. `force` bypasses both the cache and the
 * de-duplication (the header's Refresh action).
 *
 * @remarks There are deliberately **no writes here** — nothing in the Auth Policies
 * feature mutates a policy or a rule.
 */

import { useCallback, useState } from 'react';
import { getOrFetch, peek, peekFetchedAt, type EntityKey } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import { useOktaApi } from './useOktaApi';
import type { OktaPolicyType } from './useOktaApi/index';
import { createLogger } from '../../shared/utils/logger';
import { OktaRequestError } from '../../shared/scheduler/requestResult';
import { readFailureOf, type ReadFailure } from '../../shared/readFailure';
import type { OktaPolicyListItem } from '../../shared/schemas/okta';
import type { PolicyListResult } from './useOktaApi/policyOperations';

const log = createLogger('usePoliciesData');

/**
 * The only policy type the Auth Policies tab reads this release: app
 * authentication (sign-on) policies.
 */
export const AUTH_POLICY_TYPE: OktaPolicyType = 'ACCESS_POLICY';

/** Entity-cache key holding one org's fetched {@link AUTH_POLICY_TYPE} list. */
export const policiesCacheKey = (oktaOrigin: string | null | undefined): EntityKey =>
  cacheKeys.policies(oktaOrigin, AUTH_POLICY_TYPE);

/**
 * What the tab knows about the policy list.
 *
 * - `unread` — no load has completed. The list on screen is whatever the cache
 *   held, and nothing may be claimed about the org.
 * - `listed` — Okta answered. An empty list now means the org has no policies of
 *   this type, which is an answer rather than an absence.
 * - `forbidden` — Okta refused the read for this admin role (403). Not a shorter
 *   list; a different fact, and the one the empty state has to name instead of
 *   offering the reader a choice of two (`docs/claims.md`).
 */
export type PolicyReadState = 'unread' | 'listed' | 'forbidden';

/** Options for {@link usePoliciesData}. */
export interface UsePoliciesDataOptions {
  /** Connected Okta tab id; loading reports an error when absent. */
  targetTabId?: number;
  /** The connected org, which scopes the cached list. */
  oktaOrigin?: string | null;
  /** Surface a message in the tab's banner; `''` clears it. */
  onError: (message: string) => void;
}

/** Return shape of {@link usePoliciesData}. */
export interface UsePoliciesDataReturn {
  /** The loaded policies (validated `ACCESS_POLICY` rows). */
  policies: OktaPolicyListItem[];
  /** Which of the three things an empty `policies` means. See {@link PolicyReadState}. */
  readState: PolicyReadState;
  /** `true` while a load is in flight. */
  isLoading: boolean;
  /** ISO timestamp of the last completed load, or `null`. */
  lastFetchTime: string | null;
  /** Load the policy list; `force` bypasses the cache (manual refresh). */
  loadPolicies: (force?: boolean) => Promise<void>;
  /**
   * Why the last load failed, as a reason code, or `null`. What the tab renders:
   * `onError`'s message can be Okta's own text. A 403 is never here — it is
   * `readState: 'forbidden'`, a standing fact rather than a failure.
   */
  loadFailure: ReadFailure | null;
}

/**
 * The cache's own write time for a key, as an ISO string.
 *
 * Reads through {@link peekFetchedAt} rather than stamping `new Date()` at the
 * call site: a "last updated" line answers when the data was fetched, which may
 * have been by a different consumer sharing the same key.
 */
/**
 * Signals a 403 out of the cache fetcher.
 *
 * A refusal has to leave `getOrFetch` as a throw (so nothing is stored) while
 * still being told apart from a transport failure at the catch — which is a
 * distinct type, not a parsed message (`docs/claims.md`).
 */
export class PolicyReadForbiddenError extends OktaRequestError {
  constructor() {
    super(403, 'Policy read forbidden');
    this.name = 'PolicyReadForbiddenError';
  }
}

/**
 * Signals a failed (not refused) policy read out of the cache fetcher, carrying
 * its reason code so the tab can state why without reading the message.
 */
export class PolicyReadFailedError extends Error {
  constructor(
    readonly failure: ReadFailure,
    message: string,
  ) {
    super(message);
    this.name = 'PolicyReadFailedError';
  }
}

/**
 * Read one org's shared policy list through {@link policiesCacheKey}, storing an
 * answer and nothing else.
 *
 * The one place the caching rule is written, because three surfaces share the key
 * — this tab, the multi-entity search, and the collection loader — and a refusal
 * cached by any of them would be served to the others as "the org has no
 * policies". Non-answers leave as a throw, which `getOrFetch` does not store.
 *
 * @param listPolicies - The bound `useOktaApi` operation.
 * @param oktaOrigin - The org the list belongs to; scopes the cache entry.
 * @param force - Bypass the cache and any in-flight coalescing (manual refresh).
 * @returns The policies Okta listed.
 * @throws {PolicyReadForbiddenError} when the admin role may not read policies.
 * @throws {Error} carrying the failure message for anything else.
 */
export function fetchPolicyList(
  listPolicies: (type?: OktaPolicyType) => Promise<PolicyListResult>,
  oktaOrigin: string | null | undefined,
  force = false,
): Promise<OktaPolicyListItem[]> {
  return getOrFetch<OktaPolicyListItem[]>(
    policiesCacheKey(oktaOrigin),
    async () => {
      const result = await listPolicies(AUTH_POLICY_TYPE);
      if (result.outcome === 'listed') return result.policies;
      throw result.outcome === 'forbidden'
        ? new PolicyReadForbiddenError()
        : new PolicyReadFailedError(result.failure, result.message);
    },
    { force },
  );
}

function isoFetchedAt(key: EntityKey): string | null {
  const at = peekFetchedAt(key);
  return at === null ? null : new Date(at).toISOString();
}

/**
 * Manage the Auth Policies tab's data: the app authentication policy list, its
 * loading flag, the last-fetch timestamp, and the cache-first `loadPolicies`.
 *
 * @param options - See {@link UsePoliciesDataOptions}.
 * @returns The policy data plus a stable `loadPolicies`.
 *
 * @remarks `listPolicies` never throws; it reports which of three things happened
 * and this hook keeps that distinction in {@link UsePoliciesDataReturn.readState}
 * rather than flattening it into an empty array. A refusal is **not** pushed
 * through `onError`: it is not a transient failure to retry past but a standing
 * fact about the signed-in role, and the empty state is where a standing fact
 * belongs. Nor is it cached — the fetcher throws, which `getOrFetch` does not
 * store, so a role change is picked up by the next load rather than outliving it.
 */
export function usePoliciesData({
  targetTabId,
  oktaOrigin,
  onError,
}: UsePoliciesDataOptions): UsePoliciesDataReturn {
  const cacheKey = policiesCacheKey(oktaOrigin);
  // Seed from the session cache so returning to the tab paints instantly.
  const [policies, setPolicies] = useState<OktaPolicyListItem[]>(
    () => peek<OktaPolicyListItem[]>(cacheKey) ?? [],
  );
  const [isLoading, setIsLoading] = useState(false);
  const [loadFailure, setLoadFailure] = useState<ReadFailure | null>(null);
  /*
    A cache hit seeds rows but not a verdict: the entry says what was read, not
    whether this session has confirmed it. Only a completed load moves this off
    `unread`.
  */
  const [readState, setReadState] = useState<PolicyReadState>('unread');
  // Seeded from the cache, like `policies` above, so a cache hit never paints
  // real policies under "never fetched".
  const [lastFetchTime, setLastFetchTime] = useState<string | null>(() => isoFetchedAt(cacheKey));

  // Own a useOktaApi slice so the read routes through the scheduler, mirroring
  // useRulesData. No `onResult` — errors are surfaced through `onError` below.
  const { listPolicies } = useOktaApi({ targetTabId: targetTabId ?? null });

  const loadPolicies = useCallback(
    async (force: boolean = false) => {
      if (!targetTabId) {
        onError('No Okta tab connected');
        return;
      }

      setIsLoading(true);
      onError('');
      setLoadFailure(null);

      try {
        const loaded = await fetchPolicyList(listPolicies, oktaOrigin, force);
        setPolicies(loaded);
        setReadState('listed');
        setLastFetchTime(isoFetchedAt(policiesCacheKey(oktaOrigin)));
        // Outcome + count only — never policy names or descriptions.
        log.debug('Loaded auth policies', { type: AUTH_POLICY_TYPE, count: loaded.length });
      } catch (err) {
        if (err instanceof PolicyReadForbiddenError) {
          // Named on screen by the empty state, not shouted through the banner.
          setPolicies([]);
          setReadState('forbidden');
          log.debug('Policy read refused', { code: 'load_policies_forbidden' });
        } else {
          onError(err instanceof Error ? err.message : 'Failed to load auth policies');
          setLoadFailure(err instanceof PolicyReadFailedError ? err.failure : readFailureOf(err));
          setReadState('unread');
          log.error('loadPolicies failed', {
            code: 'load_policies_failed',
            type: AUTH_POLICY_TYPE,
          });
        }
      } finally {
        setIsLoading(false);
      }
    },
    [targetTabId, oktaOrigin, onError, listPolicies],
  );

  return { policies, readState, isLoading, lastFetchTime, loadPolicies, loadFailure };
}
