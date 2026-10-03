/**
 * @module sidepanel/hooks/useAskScope
 * @description The choices a scoped picker offers — the narrower question a
 * concierge card asked for, resolved into things the reader can tap.
 *
 * - **Groups that grant an app** ("what's inside a group that grants
 *   Salesforce?"): the app's assigned groups, read in one cached walk. The
 *   reader picks one; the panel never ranks a "top" one for them.
 * - **Values a user holds** ("find users who share Joe's…"): every text
 *   attribute the org can search on that this user has a value for, with that
 *   value. The reader picks the attribute; the value is the user's own, read
 *   from their profile, so it is established rather than typed or guessed.
 *
 * Read only while the scoped slot is open on an active Home with a tab, and
 * cache-first both ways.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AttributeList } from '../ask/attributes';
import { readAppGrantingGroups } from '../ask/engines/reads';
import type { AskApi } from '../ask/engines/types';
import { valueProblem, type EntityRef } from '../ask/slots';
import type { PickerScope } from '../ask/then';
import { useEntityFacts } from './useEntityFacts';

/** A list being read: not yet, could not be, or here. */
export type ScopedList<T> =
  { status: 'loading' } | { status: 'failed' } | { status: 'ready'; items: T[] };

/** One attribute a user holds a searchable value for. */
export interface HeldValue {
  /** The attribute's key. */
  key: string;
  /** The schema's label for it. */
  label: string;
  /** The user's value, exactly as their profile holds it. */
  value: string;
}

/** What a scoped picker offers. */
export type ScopedChoices =
  | { kind: 'none' }
  | { kind: 'granting-groups'; app: EntityRef; groups: ScopedList<EntityRef>; retry: () => void }
  | { kind: 'held-values'; user: EntityRef; values: ScopedList<HeldValue>; retry: () => void };

/** Options for {@link useAskScope}. */
export interface UseAskScopeOptions {
  /** Ask's scheduler-routed client slice. */
  api: AskApi;
  /** The connected org. */
  oktaOrigin: string | null | undefined;
  /** The scope in force for the open slot, or `null`. */
  scope: PickerScope | null;
  /** The org's searchable attributes, which a held value must be one of. */
  attributes: AttributeList;
  /** Whether the scoped slot is open on an active Home with a tab. */
  enabled: boolean;
}

/**
 * Resolve the open slot's scope into choices.
 *
 * @param options - See {@link UseAskScopeOptions}.
 */
export function useAskScope({
  api,
  oktaOrigin,
  scope,
  attributes,
  enabled,
}: UseAskScopeOptions): ScopedChoices {
  const app = scope?.kind === 'groups-granting-app' ? scope.app : null;
  const user = scope?.kind === 'predicate-from-user' ? scope.user : null;

  const [groupRead, setGroupRead] = useState<{
    appId: string;
    groups: EntityRef[] | null;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || !app) return;
    let live = true;
    void readAppGrantingGroups(api, app.id).then((groups) => {
      if (live) setGroupRead({ appId: app.id, groups: groups?.map((g) => g.ref) ?? null });
    });
    return () => {
      live = false;
    };
  }, [enabled, api, app, attempt]);

  const facts = useEntityFacts(api, oktaOrigin, user, enabled && user !== null);
  const { refresh } = facts;

  const retryGroups = useCallback(() => {
    setGroupRead(null);
    setAttempt((n) => n + 1);
  }, []);

  return useMemo((): ScopedChoices => {
    if (app) {
      const groups: ScopedList<EntityRef> =
        !groupRead || groupRead.appId !== app.id
          ? { status: 'loading' }
          : groupRead.groups
            ? {
                status: 'ready',
                items: [...groupRead.groups].sort((a, b) => a.name.localeCompare(b.name)),
              }
            : { status: 'failed' };
      return { kind: 'granting-groups', app, groups, retry: retryGroups };
    }
    if (user) {
      let values: ScopedList<HeldValue>;
      if (facts.failed || facts.lookup?.kind === 'missing' || attributes.status === 'failed') {
        values = { status: 'failed' };
      } else if (facts.lookup?.kind !== 'found' || attributes.status !== 'ready') {
        values = { status: 'loading' };
      } else {
        const held = facts.lookup.facts.kind === 'user' ? facts.lookup.facts.textAttributes : {};
        values = {
          status: 'ready',
          items: attributes.attributes.flatMap(({ key, label }) => {
            const value = held[key];
            return value !== undefined && valueProblem(value) === null
              ? [{ key, label, value }]
              : [];
          }),
        };
      }
      return { kind: 'held-values', user, values, retry: refresh };
    }
    return { kind: 'none' };
  }, [app, user, groupRead, retryGroups, facts.failed, facts.lookup, attributes, refresh]);
}
