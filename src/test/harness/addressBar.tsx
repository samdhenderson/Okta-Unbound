/**
 * @module test/harness/addressBar
 * @description Renders a tab under the panel's path line, for tests.
 *
 * @remarks
 * - A tab's `PageHeader` draws no back button or breadcrumbs. It publishes its address,
 *   and the panel's chrome draws the way back up.
 * - A test rendering a tab alone wraps it here to get the real `PathLine`, fed by the same
 *   projection the chrome uses (`toPanelTopAddress`). So "go back to the list" is the same
 *   click it is in the panel.
 * - The panel-wide Back is not drawn, because it needs the whole shell.
 */
import React from 'react';
import {
  PanelAddressProvider,
  usePanelAddress,
} from '../../sidepanel/contexts/PanelAddressContext';
import PathLine from '../../sidepanel/components/panelTop/PathLine';
import { toPanelTopAddress } from '../../sidepanel/components/panelTop/panelTopAddress';
import type { TabType } from '../../sidepanel/tabs';

/** The real path line, reading what the active tab published. */
const PublishedPathLine: React.FC<{ tab: TabType }> = ({ tab }) => {
  const address = usePanelAddress();
  return <PathLine {...toPanelTopAddress(address, tab)} />;
};

/**
 * Wrap `children` (one tab, rendered active) with the provider and a path line.
 *
 * @param tab - The tab under test; the line falls back to its section label.
 */
export function withAddressBar(tab: TabType, children: React.ReactNode): React.ReactElement {
  return (
    <PanelAddressProvider>
      <PublishedPathLine tab={tab} />
      {children}
    </PanelAddressProvider>
  );
}
