/**
 * @module test/harness/addressBar
 * @description Renders a tab under the panel's address bar, for tests.
 *
 * A tab's `PageHeader` no longer draws a back button or breadcrumbs; it publishes
 * its address and the panel's chrome draws the way back up. A test rendering a
 * tab alone wraps it here to get the real `AddressBar`, fed by the same
 * projection the chrome uses (`toPanelTopAddress`), so "go back to the list" is
 * the same click it is in the panel.
 */
import React from 'react';
import {
  PanelAddressProvider,
  usePanelAddress,
} from '../../sidepanel/contexts/PanelAddressContext';
import AddressBar from '../../sidepanel/components/panelTop/AddressBar';
import { toPanelTopAddress } from '../../sidepanel/components/panelTop/panelTopAddress';
import type { TabType } from '../../sidepanel/tabs';

/** The real address bar, reading what the active tab published. */
const PublishedAddressBar: React.FC<{ tab: TabType }> = ({ tab }) => {
  const address = usePanelAddress();
  return <AddressBar {...toPanelTopAddress(address, tab)} session={null} />;
};

/**
 * Wrap `children` (one tab, rendered active) with the provider and an address bar.
 *
 * @param tab - The tab under test; the bar falls back to its section label.
 */
export function withAddressBar(tab: TabType, children: React.ReactNode): React.ReactElement {
  return (
    <PanelAddressProvider>
      <PublishedAddressBar tab={tab} />
      {children}
    </PanelAddressProvider>
  );
}
