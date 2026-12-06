/**
 * @module sidepanel/components/users/comparison/ComparisonTabBar
 * @description The tab bar for the comparison surface: Overview, Groups, Apps and Attributes.
 *
 * @remarks
 * - This describes four tabs. It is not a second tab bar. The shared `Tabs` owns the roving
 *   `tabindex` and the Arrow, Home and End keys, and these four take its default `underline`
 *   variant with no glyphs, like every other section strip.
 * - **Labels only, no glyphs and no badges.** A 360px panel gives this strip 328px of track.
 *   Four labels with a glyph and a reserved two-digit badge measure 489px, and labels alone
 *   measure 292px. Each tab states its own difference count in its body instead, next to the
 *   items it counts.
 *
 * @see docs/component-primitives.md
 */
import React from 'react';
import { Tabs } from '../../shared';
import type { TabItem } from '../../shared';
import type { TabKey } from './comparisonAnalytics';

/** Props for {@link ComparisonTabBar}. */
interface ComparisonTabBarProps {
  /** Currently selected tab. */
  activeTab: TabKey;
  /** Invoked with the newly selected tab key. */
  onChange: (t: TabKey) => void;
}

/** One tab's static description, keyed to this surface's four sections. */
type ComparisonTab = TabItem & { key: TabKey };

/**
 * Narrows a key coming back out of `Tabs`, which speaks `string` because it does not know
 * this surface's four sections, without a cast.
 */
const isTabKey = (tabs: ComparisonTab[], key: string): key is TabKey =>
  tabs.some((tab) => tab.key === key);

/**
 * The comparison surface's tab bar: shared `Tabs` in its default `underline`
 * variant, four labels wide.
 */
const ComparisonTabBar: React.FC<ComparisonTabBarProps> = ({ activeTab, onChange }) => {
  const tabs: ComparisonTab[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'groups', label: 'Groups' },
    { key: 'apps', label: 'Apps' },
    { key: 'attributes', label: 'Attributes' },
  ];

  return (
    <Tabs
      tabs={tabs}
      activeKey={activeTab}
      onChange={(key) => {
        if (isTabKey(tabs, key)) onChange(key);
      }}
      ariaLabel="Comparison sections"
    />
  );
};

export default ComparisonTabBar;
