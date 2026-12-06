/**
 * @module sidepanel/hooks/useOwedLoad
 * @description Run work once per distinct input, deferring it while the surface that
 * needs it is not ready.
 *
 * @remarks
 * - Tabs stay mounted, so "only fetch while visible" is not enough: `if (!isActive) return`
 *   drops a load whose input changed while the tab was hidden, and an `[isActive]`
 *   dependency turns every revisit into a refetch. The correct shape is a latch: remember
 *   which input was last acted on, and act again only when the input differs.
 * - The latch is on an identity the caller composes, not on a cache key. `useAppsData`
 *   latches on `(tab, origin)` while caching on `origin` alone, so two Chrome tabs on one
 *   org share an inventory.
 */
import { useEffect, useRef } from 'react';

/**
 * A value identifying which input this work was done for. Compared with `===`, so it
 * must be a primitive: compose a multi-part identity into a string at the call site
 * rather than passing an object, whose identity changes every render.
 */
export type OwedIdentity = string | number | null | undefined;

/**
 * Run `run` once for each distinct `identity`, but only while `ready`.
 *
 * While `ready` is `false` the work is deferred, not dropped: an `identity` change is
 * remembered and runs once `ready` becomes `true`. A `null`/`undefined` identity means
 * "no meaningful input yet" and never runs, which keeps the "is the target known" test
 * out of every caller's `ready` expression.
 *
 * `run` is read through a ref, so an inline closure is fine and does not re-trigger.
 * `identity` is the only thing that causes a second run. If another value should too,
 * it belongs *in* the identity.
 *
 * @param ready - Whether the work may run now, typically a tab's `isActive`.
 *
 * @example
 * ```ts
 * useOwedLoad(targetTabId == null ? null : `${targetTabId}:${groupId}`, isActive, () => {
 *   void loadReferences();
 * });
 * ```
 */
export function useOwedLoad(identity: OwedIdentity, ready: boolean, run: () => void): void {
  // Kept current in an effect rather than during render: a render React discards must
  // not mutate a ref. Effects run in declaration order, so this lands before the latch.
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });

  // `undefined` is the "nothing paid for yet" sentinel. It can never collide with a
  // real identity, because an `undefined` identity is skipped outright below.
  const paidFor = useRef<OwedIdentity>(undefined);

  useEffect(() => {
    if (!ready || identity === null || identity === undefined) return;
    if (paidFor.current === identity) return;
    paidFor.current = identity;
    runRef.current();
  }, [identity, ready]);
}
