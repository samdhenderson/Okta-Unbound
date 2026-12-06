/**
 * @module sidepanel/contexts/OrgEntityIndexContext
 * @description The panel's single mount of the org snapshot index. This one owner holds the
 * four `useOrgSnapshot` reads and the four `snapshotUpdated` listeners that the
 * `sidepanel/hooks/useOrgEntityIndex` hook opens.
 *
 * @remarks
 * - `useOrgEntityIndexSource` is called here and nowhere else. Two hooks reading the same
 *   collection would open two IndexedDB reads and two broadcast listeners for one answer.
 * - Mount it once, at the shell, above both the tab panels and the launchpad. They are
 *   siblings, so no lower node can serve both.
 * - `enabled` is the union of the index's readers, not `true`. Tabs stay mounted, so being
 *   mounted says nothing about whether anyone is looking. The store is still read and
 *   broadcasts still tracked when `enabled` is `false`. What it gates is the sync, which is
 *   org-wide Okta traffic.
 *
 * @see docs/state-management.md
 */
import React, { createContext, useContext, type ReactNode } from 'react';
import {
  useOrgEntityIndexSource,
  type OrgEntityIndex,
  type UseOrgEntityIndexSourceOptions,
} from '../hooks/useOrgEntityIndex';

/**
 * `undefined` means "no provider", not "an empty index": an inert default would
 * answer every lookup `'unknown'`, turning every zero-request answer into a
 * request. A surface that forgot the provider should fail loudly.
 */
const OrgEntityIndexContext = createContext<OrgEntityIndex | undefined>(undefined);

/** Props for {@link OrgEntityIndexProvider}. */
export interface OrgEntityIndexProviderProps extends UseOrgEntityIndexSourceOptions {
  /** The subtree that may call {@link useOrgEntityIndex}. */
  children: ReactNode;
}

/** Mount the org snapshot index once and publish it to the subtree. */
export const OrgEntityIndexProvider: React.FC<OrgEntityIndexProviderProps> = ({
  oktaOrigin,
  targetTabId,
  enabled = true,
  children,
}) => {
  const index = useOrgEntityIndexSource({ oktaOrigin, targetTabId, enabled });
  return <OrgEntityIndexContext.Provider value={index}>{children}</OrgEntityIndexContext.Provider>;
};

/**
 * Read the panel's one org snapshot index. The reads and listeners belong to the
 * provider, so any number of surfaces may call this.
 *
 * @throws If called outside an {@link OrgEntityIndexProvider}.
 */
export const useOrgEntityIndex = (): OrgEntityIndex => {
  const index = useContext(OrgEntityIndexContext);
  if (!index) {
    throw new Error('useOrgEntityIndex must be used within an OrgEntityIndexProvider');
  }
  return index;
};

/**
 * Read the index where a host may legitimately have none: a rung that also renders in unit
 * tests and stories without the shell. `undefined` means "no snapshot here". The caller must
 * render what the index would answer as a named absence, never as an empty list and never by
 * fetching instead.
 */
export const useOrgEntityIndexIfMounted = (): OrgEntityIndex | undefined =>
  useContext(OrgEntityIndexContext);
