/**
 * @module sidepanel/selection/useCollectionLoader
 * @description Putting a saved collection back in the basket: the half of
 * {@link module:sidepanel/selection/collectionNames} that has to touch the org.
 *
 * The planner decides what a load will cost without spending anything. This hook
 * supplies the local lookup the planner reads, and then spends what the plan
 * says is needed.
 *
 * ## Where a local name comes from, by kind
 *
 * | Kind | Local source | If it cannot answer |
 * | --- | --- | --- |
 * | group, rule, app | `useOrgEntityIndex.lookup` — O(1) over the org snapshot | one `getGroupById` / `getAppById`; a rule has no by-id read, so it waits for the snapshot |
 * | policy | the Policies rung's own cached list | one `listPolicies` for the whole set |
 * | user | nothing — the snapshot deliberately holds no user rows | one `getUserById` each |
 *
 * The index answers three ways and the difference is load-bearing: a `miss` from
 * an *authoritative* collection means the entity is gone and no request will
 * bring it back, while `unknown` means the snapshot has not walked that
 * collection yet and a request would answer. Spending a request on the first, or
 * giving up on the second, are both wrong in ways the reader would feel.
 *
 * ## The user fan-out is the expensive one, and it is stated before it is spent
 *
 * Every `GET /api/v1/users/{id}` keys to the same scheduler bucket, which admits
 * four at a time. A collection saved without display names therefore costs one
 * request per user to reopen, and the surface says so — as a count of requests,
 * which is a fact, rather than a duration, which would be a guess.
 */
import { useCallback } from 'react';
import { useOktaApi } from '../hooks/useOktaApi';
import { useOrgEntityIndex } from '../contexts/OrgEntityIndexContext';
import { peek } from '../cache/entityCache';
import { fetchPolicyList, policiesCacheKey } from '../hooks/usePoliciesData';
import type { OktaPolicyListItem } from '../../shared/schemas/okta';
import type { Collection, CollectionRow } from './collectionStore';
import type { SelectionKind } from './selectionStore';
import {
  applyFetchedNames,
  planLoad,
  type LoadPlan,
  type LocalName,
  type UnstampedRef,
} from './collectionNames';

/** The outcome of actually loading a collection. */
export interface LoadResult {
  /** The entries to hand the basket. Empty whenever `unnamed` is not. */
  refs: UnstampedRef[];
  /**
   * Rows that could not be named, and therefore blocked the whole load.
   *
   * A cohort is loaded entire or not at all — see `collectionNames`' module doc.
   */
  unnamed: CollectionRow[];
}

/** What {@link useCollectionLoader} exposes. */
export interface CollectionLoader {
  /** What loading this collection would take, spending nothing to find out. */
  plan: (collection: Collection) => LoadPlan;
  /** Load it, spending what the plan says is needed. */
  load: (collection: Collection) => Promise<LoadResult>;
}

/** A cache key for the name of one entity, so `applyFetchedNames` can find it. */
const nameKey = (kind: SelectionKind, id: string) => `${kind}:${id}`;

/**
 * Resolve a saved collection's ids back to basket entries.
 *
 * @param options - `targetTabId` for the API, and the org origin.
 * @returns See {@link CollectionLoader}.
 *
 * @example
 * ```tsx
 * const loader = useCollectionLoader({ targetTabId, oktaOrigin });
 * const plan = loader.plan(collection);
 * if (!isImmediate(plan)) await confirmCost(userFetchCount(plan));
 * const { refs, unnamed } = await loader.load(collection);
 * ```
 */
export function useCollectionLoader(options: {
  targetTabId: number | null;
  oktaOrigin?: string | null;
}): CollectionLoader {
  const { targetTabId, oktaOrigin } = options;
  const index = useOrgEntityIndex();
  const { getUserById, getGroupById, getAppById, listPolicies } = useOktaApi({
    targetTabId: targetTabId ?? null,
    oktaOrigin: oktaOrigin ?? undefined,
  });

  /** Name one entity without touching the network, or say it cannot be done. */
  const localName = useCallback(
    (kind: SelectionKind, id: string): LocalName => {
      if (kind === 'group' || kind === 'rule' || kind === 'app') {
        const found = index.lookup(kind, id);
        if (found.status === 'hit') return { status: 'named', name: found.entity.name };
        // `miss` is only trustworthy when the snapshot has walked this
        // collection; otherwise it means "not looked at yet", not "not there".
        return found.status === 'miss' ? { status: 'absent' } : { status: 'unknown' };
      }

      if (kind === 'policy') {
        const policies = peek<OktaPolicyListItem[]>(policiesCacheKey(oktaOrigin));
        if (!policies) return { status: 'unknown' };
        const found = policies.find((policy) => policy.id === id);
        // The cached list is the whole set for this type, so an absence here is
        // a real answer rather than a gap. A policy Okta returned without a name
        // is a different thing again — present, but unnameable — so it stays
        // `unknown` rather than being rendered as a blank row.
        if (!found) return { status: 'absent' };
        return found.name ? { status: 'named', name: found.name } : { status: 'unknown' };
      }

      // Users are deliberately absent from the snapshot, so there is never a
      // local answer — every name costs its own request.
      return { status: 'unknown' };
    },
    [index, oktaOrigin],
  );

  const plan = useCallback(
    (collection: Collection) => planLoad(collection.rows, localName),
    [localName],
  );

  const load = useCallback(
    async (collection: Collection): Promise<LoadResult> => {
      const current = planLoad(collection.rows, localName);
      const fetched = new Map<string, string>();

      // Policies first, and as one call: the list read names every policy the
      // collection holds, so fanning out per id would buy nothing.
      if (current.needsFetch.policy?.length) {
        // Unreadable policies leave their rows showing the stored id, which is
        // what a collection row falls back to anyway. Caught here rather than
        // cached, so the Policies tab can still tell a refusal from an empty org.
        const policies = await fetchPolicyList(listPolicies, oktaOrigin).catch(() => []);
        for (const id of current.needsFetch.policy) {
          const found = policies?.find((policy) => policy.id === id);
          if (found?.name) fetched.set(nameKey('policy', id), found.name);
        }
      }

      for (const id of current.needsFetch.group ?? []) {
        const group = await getGroupById(id);
        if (group?.name) fetched.set(nameKey('group', id), group.name);
      }

      for (const id of current.needsFetch.app ?? []) {
        const app = await getAppById(id);
        // Only `found` yields a name. `missing` is an authoritative absence and the
        // transport outcomes are unknowns — all three leave the row unnamed, which
        // refuses the load rather than guessing at a cohort member.
        if (app.kind === 'found' && app.app.label) fetched.set(nameKey('app', id), app.app.label);
      }

      // The expensive one, and the reason the surface states its cost first.
      for (const id of current.needsFetch.user ?? []) {
        const user = await getUserById(id);
        if (user) {
          const full = `${user.firstName} ${user.lastName}`.trim();
          fetched.set(nameKey('user', id), full.length > 0 ? full : user.login);
        }
      }

      const { refs, unnamed } = applyFetchedNames(current, collection.rows, fetched);
      // Whole or nothing: a cohort missing twenty people is the failure this
      // feature exists to prevent, and a bulk write is what happens next.
      return unnamed.length > 0 ? { refs: [], unnamed } : { refs, unnamed: [] };
    },
    [localName, listPolicies, oktaOrigin, getGroupById, getAppById, getUserById],
  );

  return { plan, load };
}
