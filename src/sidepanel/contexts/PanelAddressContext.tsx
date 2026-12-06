/**
 * @module sidepanel/contexts/PanelAddressContext
 * @description Where the reader is browsing: the active tab's view-stack entry, published for the
 * panel's global chrome to read.
 *
 * @remarks
 * - Every tab stays mounted, so every tab's `PageHeader` is alive at once and only the active one
 *   may speak. {@link usePublishAddress} publishes while its caller is active and withdraws on
 *   deactivate or unmount, so a hidden tab never leaves a stale entry behind.
 * - A withdrawal only clears the entry its own publisher wrote. When one tab deactivates as
 *   another activates, the order the two effects run in cannot erase the incoming entry.
 * - The publisher and the reader sit on two contexts. A publisher reads only the stable setter, so
 *   publishing never re-renders the publisher, which is what lets it publish after every render
 *   without looping.
 * - Absence is a first-class answer: without a provider (a story, a unit test) publishing is a
 *   no-op and {@link usePanelAddress} returns `null`.
 * - Nothing in this module logs the ids it carries.
 */
import React, { createContext, useContext, useEffect, useId, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { TabType } from '../tabs';
import type { OktaAdminTarget } from '../../shared/utils/oktaUrl';

/** One crumb between a section's root and the view on screen. */
export interface PanelAddressCrumb {
  /** Visible label: the view-stack crumb's own label. */
  label: string;
  /** Pops back to this crumb. */
  onSelect?: () => void;
}

/** The active tab's address: its section, the trail inside it, and the entity on screen. */
export interface PanelAddress {
  /** The tab that published this entry. */
  tabId: TabType;
  /** The section's label, from `TAB_DEFS`. */
  section: string;
  /**
   * Crumbs strictly between the section root and the current view, root-first.
   * Empty at the root and on the first pushed rung.
   */
  trail: PanelAddressCrumb[];
  /** The current entity's display name, when the rung describes one. */
  name?: string;
  /**
   * The label of the pushed view on screen, when the rung is below the section
   * root: the view stack's own crumb label. Names a pushed rung that describes
   * no entity (`Compare users`, `Duplicate rules`), and stands in for
   * {@link PanelAddress.name} until the entity has loaded. Absent at the root.
   */
  current?: string;
  /** The value of the entity descriptor's `id` fact, when it carries one. */
  id?: string;
  /** Admin Console deep-link target from the entity descriptor. */
  link?: OktaAdminTarget;
  /** A non-entity rung's subtitle. */
  blurb?: string;
  /** Pops one level toward the section root; absent at the root. */
  onUp?: () => void;
  /** Pops straight to the section root; absent at the root. */
  popToRoot?: () => void;
  /**
   * The rung's identity inside its tab: the view stack's crumb keys, root first.
   * Absent for a tab with no stack, whose one place is the section. With
   * {@link PanelAddress.tabId} it names the place the panel is at, which is what the panel's
   * history records.
   */
  place?: string;
  /**
   * Puts this exact rung back from anywhere: the panel's Back. Absent for a tab
   * with no stack, where going back is going to the section.
   */
  restore?: () => void;
}

/** The entry on screen, tagged with the publisher that wrote it. */
interface Published {
  owner: string;
  entry: PanelAddress;
}

/** The stable write half, read by publishers. */
interface PanelAddressWriter {
  publish: (owner: string, entry: PanelAddress) => void;
  withdraw: (owner: string) => void;
}

const PanelAddressValueContext = createContext<PanelAddress | null>(null);
const PanelAddressWriterContext = createContext<PanelAddressWriter | null>(null);

/**
 * Whether two entries would render identically and act identically. Callbacks
 * compare by identity: a fresh handler must replace a stale one.
 */
function sameAddress(a: PanelAddress, b: PanelAddress): boolean {
  return (
    a.tabId === b.tabId &&
    a.section === b.section &&
    a.name === b.name &&
    a.current === b.current &&
    a.id === b.id &&
    a.blurb === b.blurb &&
    a.onUp === b.onUp &&
    a.popToRoot === b.popToRoot &&
    a.place === b.place &&
    a.restore === b.restore &&
    a.link?.type === b.link?.type &&
    a.link?.id === b.link?.id &&
    (a.link?.type === 'app' && b.link?.type === 'app' ? a.link.name === b.link.name : true) &&
    a.trail.length === b.trail.length &&
    a.trail.every(
      (crumb, i) => crumb.label === b.trail[i].label && crumb.onSelect === b.trail[i].onSelect,
    )
  );
}

/** Holds the published address for the subtree. Mount once, around the panel shell. */
export const PanelAddressProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [published, setPublished] = useState<Published | null>(null);

  const writer = useMemo<PanelAddressWriter>(
    () => ({
      publish: (owner, entry) =>
        setPublished((prev) =>
          prev && prev.owner === owner && sameAddress(prev.entry, entry) ? prev : { owner, entry },
        ),
      withdraw: (owner) => setPublished((prev) => (prev && prev.owner === owner ? null : prev)),
    }),
    [],
  );

  return (
    <PanelAddressWriterContext.Provider value={writer}>
      <PanelAddressValueContext.Provider value={published?.entry ?? null}>
        {children}
      </PanelAddressValueContext.Provider>
    </PanelAddressWriterContext.Provider>
  );
};

/**
 * The active tab's address, or `null` when no active tab has published one or
 * there is no provider.
 */
export function usePanelAddress(): PanelAddress | null {
  return useContext(PanelAddressValueContext);
}

/**
 * Publish `entry` as the panel's address while `isActive`; withdraw it on
 * deactivate, on unmount, and when `entry` becomes `null`. A no-op without a
 * provider.
 *
 * Pass the tab's `isActive`, never a bare `true`: every tab stays mounted, and
 * only the visible one may own the address.
 *
 * @param entry - What the caller's rung is, or `null` for nothing to publish.
 * @param isActive - Whether the caller's tab is the visible one.
 */
export function usePublishAddress(entry: PanelAddress | null, isActive: boolean): void {
  const writer = useContext(PanelAddressWriterContext);
  const owner = useId();

  // After every render: `entry` is rebuilt each render, and the writer drops an
  // entry equal to the one on screen, so an unchanged rung costs no update.
  useEffect(() => {
    if (!writer || !isActive) return;
    if (entry) writer.publish(owner, entry);
    else writer.withdraw(owner);
  });

  useEffect(() => {
    if (!writer || !isActive) return;
    return () => writer.withdraw(owner);
  }, [writer, isActive, owner]);
}
