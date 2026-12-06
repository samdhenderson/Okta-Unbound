/**
 * @module sidepanel/components/rules/builder/preview/useDefaultUserTypeId
 * @description The org's default user type id, for the preview's custom-type count:
 * `GET /api/v1/meta/types/user`, the type with `default: true`.
 *
 * @remarks
 * - One request, cache-first (`cacheKeys.defaultUserTypeId`, `TTL_LONG`), made while the rung
 *   is on screen and an Okta tab is connected. The id is held per org.
 * - The list is read through the scheduler path (`makeApiRequest`), validated with zod, and
 *   reduced to one id.
 * - Exactly one default type answers. None or several, a failed read, or a malformed
 *   response yields `null`, and the count stays withheld (`default-user-type-not-read`),
 *   never guessed.
 * - A failure is not cached, so the next mount reads again.
 * - Logs a code only.
 *
 * @see docs/rule-builder.md
 */
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { createLogger } from '../../../../../shared/utils/logger';
import { getOrFetch } from '../../../../cache/entityCache';
import { cacheKeys, TTL_LONG } from '../../../../cache/keys';
import type { CoreApi } from '../../../../hooks/useOktaApi/core';

const log = createLogger('useDefaultUserTypeId');

/** The read's `reason` in the request log. */
const REASON = 'Read the org’s default user type for the rule preview';

/** One user type, reduced to what picks the default. */
const userTypeSchema = z.object({
  id: z.string(),
  default: z.boolean().optional().catch(undefined),
});

/**
 * The default type's id from a `GET /api/v1/meta/types/user` payload, or `null`
 * unless exactly one type is flagged `default`.
 *
 * @param data - The untrusted response data.
 */
export function defaultUserTypeIdOf(data: unknown): string | null {
  if (!Array.isArray(data)) return null;
  const defaults: string[] = [];
  for (const row of data) {
    const parsed = userTypeSchema.safeParse(row);
    if (parsed.success && parsed.data.default === true) defaults.push(parsed.data.id);
  }
  return defaults.length === 1 ? defaults[0] : null;
}

/** Options for {@link useDefaultUserTypeId}. */
export interface UseDefaultUserTypeIdOptions {
  /** The scheduler-routed request function, or `null` when no Okta tab is connected. */
  makeApiRequest: CoreApi['makeApiRequest'] | null;
  /** Whether the rung is on screen. Nothing is read while it is not. */
  isActive: boolean;
  /** The connected org. The id held is scoped to it. */
  oktaOrigin: string | null;
}

/**
 * The org's default user type id, or `null` while unread, unavailable, or not
 * exactly one.
 */
export function useDefaultUserTypeId({
  makeApiRequest,
  isActive,
  oktaOrigin,
}: UseDefaultUserTypeIdOptions): string | null {
  const [held, setHeld] = useState<{ origin: string | null; id: string | null }>({
    origin: oktaOrigin,
    id: null,
  });
  const requestedRef = useRef<string | null | undefined>(undefined);
  const request = makeApiRequest;

  useEffect(() => {
    if (!isActive || !request || requestedRef.current === oktaOrigin) return;
    requestedRef.current = oktaOrigin;
    const origin = oktaOrigin;
    void getOrFetch<string | null>(
      cacheKeys.defaultUserTypeId(origin),
      async () => {
        const response = await request('/api/v1/meta/types/user', { reason: REASON });
        const id = response.success ? defaultUserTypeIdOf(response.data) : null;
        // Not cached unless it answered: a throw is a miss, and is retried next mount.
        if (id === null) throw new Error('default user type not read');
        return id;
      },
      { ttl: TTL_LONG },
    )
      .catch(() => {
        log.warn('Rule preview could not read the default user type', { code: 'type_failed' });
        return null;
      })
      .then((id) => setHeld({ origin, id }));
  }, [isActive, request, oktaOrigin]);

  return held.origin === oktaOrigin ? held.id : null;
}
