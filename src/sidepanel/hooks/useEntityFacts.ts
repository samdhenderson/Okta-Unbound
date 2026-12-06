/**
 * @module sidepanel/hooks/useEntityFacts
 * @description One entity's facts for Home, the group pulled in as Home's subject,
 * read when asked for.
 *
 * @remarks
 * - One entity at a time, never every pin at once. A read is cache-first and makes one
 *   request, and only while Home is on screen with a connected tab.
 * - A fresh entry under `cacheKeys.entityFacts` is served with no request. Refresh forces
 *   a re-read.
 * - The read time is the cache entry's own, so "Read at" states when Okta answered, not
 *   when the card last rendered.
 */
import { useCallback } from 'react';
import { peekFetchedAt } from '../cache/entityCache';
import { cacheKeys, TTL_SHORT } from '../cache/keys';
import { useEntityQuery } from '../cache/useEntityQuery';
import {
  readEntityFacts,
  type EntityFactsApi,
  type EntityLookup,
} from '../entityFacts/entityFacts';
import type { WorkingSetRef } from '../../shared/storage/workingSetStore';

/** What {@link useEntityFacts} returns. */
export interface EntityFactsRead {
  /** The settled read, or `null` before one has arrived. */
  lookup: EntityLookup | null;
  /** A read is in flight with nothing yet to show. */
  isLoading: boolean;
  /** The last read failed. Any facts still shown are from the read before it. */
  failed: boolean;
  /** When Okta answered the read on show, in epoch millis; `null` with nothing shown. */
  readAt: number | null;
  /** Read the entity again, bypassing the cache. */
  refresh: () => void;
}

/**
 * Read one entity's facts while `enabled`.
 *
 * @param api - The scheduler-routed transport.
 * @param oktaOrigin - The connected org; the cached answer is that org's.
 * @param pin - The entity, or `null` when there is none to read.
 * @param enabled - Whether Home is on screen with a connected Okta tab.
 */
export function useEntityFacts(
  api: EntityFactsApi,
  oktaOrigin: string | null | undefined,
  pin: Pick<WorkingSetRef, 'kind' | 'id'> | null,
  enabled: boolean,
): EntityFactsRead {
  const key = cacheKeys.entityFacts(oktaOrigin, pin?.kind ?? 'none', pin?.id ?? 'none');
  const query = useEntityQuery<EntityLookup>(
    key,
    () => (pin ? readEntityFacts(api, pin) : Promise.reject(new Error('No entity to read'))),
    { enabled: enabled && pin !== null, ttl: TTL_SHORT },
  );
  const { refetch } = query;
  const refresh = useCallback(() => void refetch(), [refetch]);
  const lookup = pin ? query.data : null;
  return {
    lookup,
    isLoading: query.isLoading,
    failed: query.error !== null,
    readAt: lookup ? peekFetchedAt(key) : null,
    refresh,
  };
}
