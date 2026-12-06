/**
 * @module sidepanel/contexts/PanelHistoryContext
 * @description Mounts the panel's one history (`usePanelHistory`) around the shell, and
 * hands its Back to the panel top.
 *
 * @remarks
 * - The provider sits inside `PanelAddressProvider`, because the history is fed by the
 *   address the active tab publishes.
 * - It wraps the shell in a `display: contents` element, so it takes no box and moves no
 *   layout. The element's capture-phase pointer-down and key-down handlers arm the place
 *   on screen, because the reader acted there.
 * - React's synthetic events run through portals too, so a `Modal` opened inside a tab
 *   counts.
 * - Without a provider (a story, a unit test) {@link usePanelBack} returns `null`, and
 *   the panel top omits Back.
 *
 * @see docs/page-shell.md
 */
import React, { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { usePanelAddress } from './PanelAddressContext';
import { usePanelHistory } from '../hooks/usePanelHistory';
import type { TabType } from '../tabs';

/** Back, as the panel top draws it. */
export interface PanelBack {
  /** Where Back goes: the destination's name, for `Back to <label>`. */
  label: string;
  /** Go there. */
  onBack: () => void;
}

const PanelBackContext = createContext<PanelBack | null>(null);

/** Props for {@link PanelHistoryProvider}. */
export interface PanelHistoryProviderProps {
  /** Show a section: the shell's tab change, which Back calls before restoring a rung. */
  onNavigate: (tabId: TabType) => void;
  /** The shell. */
  children: ReactNode;
}

/** Holds the panel's history for the subtree. Mount once, around the shell. */
export const PanelHistoryProvider: React.FC<PanelHistoryProviderProps> = ({
  onNavigate,
  children,
}) => {
  const history = usePanelHistory({ address: usePanelAddress(), onNavigate });
  const { target, back, arm } = history;
  const label = target?.label ?? null;
  const value = useMemo<PanelBack | null>(
    () => (label === null ? null : { label, onBack: back }),
    [label, back],
  );

  return (
    <PanelBackContext.Provider value={value}>
      <div className="contents" onPointerDownCapture={arm} onKeyDownCapture={arm}>
        {children}
      </div>
    </PanelBackContext.Provider>
  );
};

/** Back's destination and action, or `null` when there is nowhere to go back to. */
export function usePanelBack(): PanelBack | null {
  return useContext(PanelBackContext);
}
