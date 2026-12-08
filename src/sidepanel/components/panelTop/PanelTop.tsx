/**
 * @module sidepanel/components/panelTop/PanelTop
 * @description The panel's top chrome: two rows on one white surface, 96px in all (8px, a
 * 40px row, 8px, a 32px row, 8px), padded to the gutter.
 *
 * @remarks
 * - Layout only. Every live piece arrives as a slot or plain data, so this file knows nothing
 *   about Okta, sessions, the view stack or the history. There are no horizontal rules: the
 *   only edge is where the white chrome meets the canvas.
 * - Row one is `[path field] [Menu]`: what the panel is browsing and the way back, then the
 *   Menu button at the right end. Nothing about the Okta tab.
 * - Row two is `[Okta context] ... [Selection] [Refresh]`: the live Okta tab on the left,
 *   growing into the free width, and the session's controls at the right end, Refresh under the
 *   Menu button. It never names what you are browsing (Refresh names it in its accessible label
 *   only).
 * - The Menu button and the spine it grows into (the `trigger` slot) sit absolutely over row
 *   one's right end, above the menu overlay, so the button stays put and clickable while the
 *   menu covers both rows. The surface sits above the scroller's sticky bands, so the menu and
 *   the path's hidden-levels menu can overlay them.
 * - The surface is fixed chrome, outside the scroller and never sticky, so it publishes no
 *   height: the scroller's own top edge begins beneath it. The `banner` slot
 *   (`ConnectionBanner`) sits under row two on the same surface and grows it by its own height
 *   and one more 8px step while showing.
 * - The first-run intro is keyed on `intro`. The surface carries it as `data-intro`, the
 *   `IntroStrip` plays across row one out of the Menu button until the reveal, and the context,
 *   the path and Refresh fade in at the reveal (`.intro-reveal`). A tap anywhere on the surface
 *   calls `onSkipIntro`, and does nothing else, while it plays.
 *
 * @see docs/page-shell.md
 */
import React from 'react';
import { IconButton } from '../shared';
import Icon from '../shared/Icon';
import PathLine, { type PathBack, type PathLineProps, type PathSwitcher } from './PathLine';
import IntroStrip from './IntroStrip';
import { useAddressCrossfade } from './useAddressCrossfade';
import type { PanelTopIntroPhase } from './usePanelTopMark';

/** The intro phases the strip is on screen for; it is gone by the reveal. */
const STRIP_PHASES: ReadonlySet<PanelTopIntroPhase> = new Set([
  'pre',
  'spread',
  'gather',
  'absorb',
]);

/** A stagger index for an `.intro-reveal` item. */
const revealStep = (i: number) => ({ '--i': i }) as React.CSSProperties;

/** The address's own data: the path, the entity and its id. */
export type PanelTopAddress = Pick<
  PathLineProps,
  'section' | 'onSectionClick' | 'crumbs' | 'name' | 'id' | 'label'
>;

/** Props for the panel top. */
export interface PanelTopProps {
  /**
   * The Menu button and the spine it grows into, the launchpad's trigger. Positioned by this
   * component, over row one's right end.
   */
  trigger: React.ReactNode;
  /** Where the panel is. Held through the crossfade when {@link PanelTopProps.addressKey} changes. */
  address: PanelTopAddress;
  /**
   * Identity of the place shown: the entity id, or the section key at a root. A change
   * crossfades the path, and an unchanged key swaps silently (a refresh).
   */
  addressKey: string;
  /** The panel's Back, leading the path field. Omitted when there is nowhere to go. */
  back?: PathBack | null;
  /** The section switcher the path field's section label opens. */
  switcher?: PathSwitcher;
  /** The Okta context, the live Okta tab's status and offer, leading row two. */
  context: React.ReactNode;
  /** The selection control, before Refresh. Omitted at zero. */
  selection?: React.ReactNode;
  /** Re-read whatever the panel is showing. */
  onRefresh: () => void;
  /** Refresh's accessible name and tooltip. Defaults to `Refresh`. */
  refreshLabel?: string;
  /**
   * The launchpad overlay. It positions itself (absolute, from the top) inside
   * this surface and sits below the Menu button.
   */
  menu?: React.ReactNode;
  /** Whether {@link PanelTopProps.menu} is open. Both rows go inert under it. */
  menuOpen?: boolean;
  /**
   * Pointer handlers for the whole surface, the region the menu's pointer-leave close
   * measures.
   */
  surfaceHandlers?: {
    onPointerEnter: () => void;
    onPointerLeave: () => void;
  };
  /** The first-run intro's phase. Defaults to `done`, the chrome at rest. */
  intro?: PanelTopIntroPhase;
  /** Finish the intro at once. A tap on the surface while it plays calls this and only this. */
  onSkipIntro?: () => void;
  /** The connection banner, under row two. Renders nothing while the connection is fine. */
  banner?: React.ReactNode;
}

/** The panel's top chrome. */
const PanelTop: React.FC<PanelTopProps> = ({
  trigger,
  address,
  addressKey,
  back,
  switcher,
  context,
  selection,
  onRefresh,
  refreshLabel = 'Refresh',
  menu,
  menuOpen = false,
  surfaceHandlers,
  intro = 'done',
  onSkipIntro,
  banner,
}) => {
  const { shown, fading } = useAddressCrossfade(addressKey, address);
  // Captured, and stopped: a tap during the intro only finishes it, so it never
  // also lands on the Menu button (the launchpad stays shut) or on Refresh.
  const skipOnTap = (event: React.MouseEvent) => {
    event.stopPropagation();
    onSkipIntro?.();
  };

  return (
    // `z-40`: the menus overlay the scroller beneath, so the surface must out-rank
    // its sticky bands (`PageHeader` z-20, `ActionBar` z-30). A sibling of the
    // scroller, never its ancestor, so this context traps no band inside it.
    <div
      className="relative z-40 bg-white"
      data-intro={intro}
      onClickCapture={intro === 'done' ? undefined : skipOnTap}
      onPointerEnter={surfaceHandlers?.onPointerEnter}
      onPointerLeave={surfaceHandlers?.onPointerLeave}
    >
      <div
        aria-hidden={menuOpen}
        inert={menuOpen}
        className="flex flex-col gap-2 px-(--sp-gutter) py-2"
      >
        {/* Row one: 40px. The path field takes the width the Menu button leaves. */}
        <div className="relative flex h-10 min-w-0 items-center gap-2">
          <div className="intro-reveal flex min-w-0 flex-1" style={revealStep(1)}>
            <PathLine {...shown} back={back} switcher={switcher} fading={fading} />
          </div>
          {/* The Menu button's place; the button itself sits above, in `trigger`. */}
          <div aria-hidden="true" className="h-10 w-13.5 shrink-0" />
          {STRIP_PHASES.has(intro) && <IntroStrip />}
        </div>
        {/* Row two: 32px, every item centred on it. */}
        <div className="flex h-8 min-w-0 items-center gap-2">
          <div className="intro-reveal flex min-w-0 flex-1" style={revealStep(0)}>
            {context}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {selection}
            {/* 32px square — `IconButton md` is `p-1.5` around a 20px glyph. */}
            <div className="intro-reveal flex" style={revealStep(2)}>
              <IconButton label={refreshLabel} onClick={onRefresh}>
                <Icon type="refresh" size="md" />
              </IconButton>
            </div>
          </div>
        </div>
        {banner}
      </div>
      {menu}
      {/* Above the menu (`z-10`), so the Menu button stays in place and clickable
          while it is open, and the spine it grows into sits beside the column. */}
      <div className="absolute top-2 right-(--sp-gutter) z-20">{trigger}</div>
    </div>
  );
};

export default PanelTop;
