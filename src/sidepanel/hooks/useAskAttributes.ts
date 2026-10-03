/**
 * @module sidepanel/hooks/useAskAttributes
 * @description The org's string attributes, read the moment a predicate slot
 * opens — never before, and never while Home is off screen.
 *
 * Cache-first against the same key the Users tab's Profile pane fills, so an
 * org whose schema was already read costs nothing. A failed read is reported
 * as failed rather than as an empty list: "this org defines no attribute" and
 * "the schema did not arrive" are different facts — and a failed read can be
 * asked for again.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { searchableAttributes, type AttributeList } from '../ask/attributes';
import { readUserSchema } from '../ask/engines/reads';
import type { AskApi } from '../ask/engines/types';
import type { OktaUserProfileSchema } from '../../shared/schemas/okta';

/** What {@link useAskAttributes} returns. */
export interface AskAttributes {
  /** The list, as the picker can know it. */
  list: AttributeList;
  /** Read the schema again — the way out of a failed read. */
  retry: () => void;
}

/**
 * Read the org's attributes while `enabled`.
 *
 * @param api - Ask's scheduler-routed client slice.
 * @param oktaOrigin - The connected org; a different org is a different list.
 * @param enabled - Whether a predicate slot is open on an active Home with a tab.
 * @returns The list, and a way to read it again.
 */
export function useAskAttributes(
  api: AskApi,
  oktaOrigin: string | null | undefined,
  enabled: boolean,
): AskAttributes {
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{
    origin: string | null | undefined;
    schema: OktaUserProfileSchema | null;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void readUserSchema(api, oktaOrigin).then((schema) => {
      if (live) setRead({ origin: oktaOrigin, schema });
    });
    return () => {
      live = false;
    };
  }, [enabled, api, oktaOrigin, attempt]);

  const retry = useCallback(() => {
    setRead(null);
    setAttempt((n) => n + 1);
  }, []);

  const list = useMemo((): AttributeList => {
    if (!read || read.origin !== oktaOrigin) return { status: 'loading' };
    return read.schema
      ? { status: 'ready', attributes: searchableAttributes(read.schema) }
      : { status: 'failed' };
  }, [read, oktaOrigin]);
  return useMemo(() => ({ list, retry }), [list, retry]);
}
