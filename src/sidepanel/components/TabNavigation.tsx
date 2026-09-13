/**
 * @module sidepanel/components/TabNavigation
 * @description The top icon rail for switching between the side panel's main views.
 *
 * Renders `RAIL_TAB_DEFS` from the {@link module:sidepanel/tabs} registry via the
 * shared {@link Tabs} strip (`rail` variant). That is a **subset** of the panel's
 * sections: Explorer and History carry `railHidden` and are reached through the ⌘K
 * palette, so on either of them the rail shows no active tab and no indicator.
 * Inactive tabs render as icons only and the active tab's label unfurls beside its
 * glyph, because the panel can be dragged to 360px; every tab keeps its label as its
 * accessible name whether or not it is visible.
 *
 * This `<nav>` is the bottom band of the top-chrome slab and carries the single rule
 * that closes that slab against whatever scrolls beneath it. It is not sticky and
 * publishes no height — it sits outside the panel's scroller, so a `PageHeader` pins
 * at that scroller's own top edge, which already begins below this rail. The ⌘K
 * affordance lives at the trailing end of this strip, not on `ContextBar`, because
 * this strip is where a user looks for a section and finds it missing.
 */
import React from 'react';
import { Button, Tabs, type TabItem } from './shared';
import { RAIL_TAB_DEFS, type TabType } from '../tabs';

export type { TabType } from '../tabs';

/**
 * Which modifier the ⌘K chord is printed with. `apple` prints `⌘K`; everything
 * else prints `Ctrl K`, which is the chord `useCommandPalette` actually listens
 * for off a Mac.
 */
export type ShortcutPlatform = 'apple' | 'other';

/** Props for {@link TabNavigation}. */
interface TabNavigationProps {
  /** Currently selected tab, rendered with its label unfurled and the indicator beneath. */
  activeTab: TabType;
  /** Called with the chosen tab id when a tab is clicked. */
  onTabChange: (tab: TabType) => void;
  /**
   * Opens the ⌘K palette. Wire this to `useCommandPalette().open` — the shell owns
   * that state, because the chord's listener must be registered exactly once and
   * every tab stays mounted.
   */
  onOpenCommandPalette: () => void;
  /**
   * Which chord glyph to print. Defaults to the running platform, detected from
   * the user agent; pass it explicitly to render the other one (the stories show
   * both, and a Mac user should never be told to press Ctrl).
   */
  shortcutPlatform?: ShortcutPlatform;
}

/** The chord as it is drawn — a symbol on Apple platforms, a word elsewhere. */
const CHORD_GLYPH: Record<ShortcutPlatform, string> = {
  apple: '⌘K',
  other: 'Ctrl K',
};

/**
 * The chord as it is *spoken*. `⌘` has no reliable pronunciation across screen
 * readers, so the button's accessible name spells the modifier out instead of
 * leaving a reader to guess at a glyph.
 */
const CHORD_SPOKEN: Record<ShortcutPlatform, string> = {
  apple: 'Command K',
  other: 'Ctrl K',
};

/**
 * Whether this panel is running on an Apple platform. Read from the user-agent
 * string rather than the deprecated `navigator.platform`, and
 * `globalThis.`-qualified because eslint's `no-undef` runs off the explicit DOM
 * globals allow-list in `eslint.config.js`.
 */
function isApplePlatform(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(globalThis.navigator.userAgent);
}

// `RAIL_TAB_DEFS`, not `TAB_DEFS`: the rail is the only consumer that reads the
// shorter list. Everything enumerating *sections* reads the full registry, or a
// rail-hidden tab becomes unreachable rather than keyboard-only.
const TAB_ITEMS: TabItem[] = RAIL_TAB_DEFS.map(({ id, label, icon }) => ({
  key: id,
  label,
  icon,
}));

/**
 * Renders the horizontal tab navigation, the ⌘K palette affordance beside it, and
 * reports selection via `onTabChange`.
 */
const TabNavigation: React.FC<TabNavigationProps> = ({
  activeTab,
  onTabChange,
  onOpenCommandPalette,
  shortcutPlatform,
}) => {
  const platform: ShortcutPlatform = shortcutPlatform ?? (isApplePlatform() ? 'apple' : 'other');

  return (
    <nav className="shrink-0 flex items-center bg-white border-b border-neutral-200">
      {/* `min-w-0` so the strip, not the button, gives way as the panel narrows:
          the rail already scrolls with edge fades. */}
      <Tabs
        tabs={TAB_ITEMS}
        activeKey={activeTab}
        onChange={(key) => onTabChange(key as TabType)}
        variant="rail"
        ariaLabel="Main sections"
        className="min-w-0 flex-1"
      />
      {/* Outside the tablist: it is not a section, and a `role="tab"` sibling that
          opens a dialog would lie to a reader. The `mb-1.5` cancels the rail's own
          `pb-1.5` (its indicator track) so the button's box lines up with the tab
          rows rather than the strip's padding. */}
      <Button
        variant="ghost"
        size="sm"
        icon="search"
        onClick={onOpenCommandPalette}
        className="shrink-0 mb-1.5 me-(--sp-gutter)"
      >
        <span className="sr-only">Search and jump to a section, {CHORD_SPOKEN[platform]}</span>
        {/* Hidden from the reader: the `sr-only` name above already spells the
            chord out in words. */}
        <span aria-hidden="true">{CHORD_GLYPH[platform]}</span>
      </Button>
    </nav>
  );
};

export default TabNavigation;
