/**
 * @module sidepanel/components/panelTop/PanelTop
 * @description The panel's top chrome: two lines on one white surface, 84px in all.
 *
 * - **The chrome bar** (48px): `[Menu] [Okta context] [Selection] [Refresh]` — the
 *   session's controls and the live Okta tab. It never names what you are browsing
 *   (Refresh names it in its accessible label only).
 * - **The path line** (36px): `[Back] [section › crumbs › entity] [id]` — what the
 *   panel is browsing, and the way back. Nothing about the Okta tab.
 *
 * Layout only. The Menu button sits absolutely at the bar's leading edge, above the
 * menu overlay, so it stays put — and clickable — while the menu covers both lines.
 * The surface sits above the scroller's sticky bands, so the menu (and the path's
 * hidden-levels menu) can overlay them. When the menu opens, both lines blur out and
 * go `inert`. A changed `addressKey` crossfades the path.
 *
 * The surface is fixed chrome — outside the scroller, never sticky — so it publishes
 * no height: the scroller's own top edge begins beneath it. The `banner` slot (the
 * {@link ConnectionBanner}) sits under the path line on the same surface and grows
 * it by its own height while showing.
 *
 * The first-run intro is keyed on `intro`: the surface carries it as `data-intro`,
 * the {@link IntroStrip} plays across the chrome bar from the Menu button until the
 * reveal, the context, the path and Refresh fade in at the reveal (`.intro-reveal`),
 * and a tap anywhere on the surface calls `onSkipIntro` — and does nothing else —
 * while it plays.
 *
 * Every live piece arrives as a slot or plain data, so this file knows nothing about
 * Okta, sessions, the view stack or the history. There are no horizontal rules: the
 * only edge is where the white chrome meets the canvas.
 */
import React from 'react';
import { IconButton } from '../shared';
import Icon from '../shared/Icon';
import PathLine, { type PathBack, type PathLineProps } from './PathLine';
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

/** The address's own data — the path, the entity and its id. */
export type PanelTopAddress = Pick<
  PathLineProps,
  'section' | 'onSectionClick' | 'crumbs' | 'name' | 'id' | 'label'
>;

/** Props for {@link PanelTop}. */
export interface PanelTopProps {
  /** The Menu button — the launchpad's trigger. Positioned by this component. */
  trigger: React.ReactNode;
  /** Where the panel is. Held through the crossfade when {@link PanelTopProps.addressKey} changes. */
  address: PanelTopAddress;
  /**
   * Identity of the place shown — the entity id, or the section key at a root. A
   * change crossfades the path; an unchanged key swaps silently (a refresh).
   */
  addressKey: string;
  /** The panel's Back, leading the path line. Omitted when there is nowhere to go. */
  back?: PathBack | null;
  /** The Okta context — the live Okta tab's status and offer, in the chrome bar. */
  context: React.ReactNode;
  /** The selection control, between the context and Refresh. Omitted at zero. */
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
  /** Whether {@link PanelTopProps.menu} is open — both lines blur out and go inert. */
  menuOpen?: boolean;
  /**
   * Pointer handlers for the whole surface — the region the menu's pointer-leave
   * close measures.
   */
  surfaceHandlers?: {
    onPointerEnter: () => void;
    onPointerLeave: () => void;
  };
  /** The first-run intro's phase. Defaults to `done` — the chrome at rest. */
  intro?: PanelTopIntroPhase;
  /** Finish the intro at once. A tap on the surface while it plays calls this and only this. */
  onSkipIntro?: () => void;
  /** The connection banner, under the path line. Renders nothing while the connection is fine. */
  banner?: React.ReactNode;
}

/** The panel's top chrome — see the module description. */
const PanelTop: React.FC<PanelTopProps> = ({
  trigger,
  address,
  addressKey,
  back,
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
        className={`[transition:opacity_var(--dur-quick)_var(--ease-standard),filter_var(--dur-move)_var(--ease-standard)] ${menuOpen ? 'pointer-events-none opacity-0 blur-[3px]' : 'opacity-100 blur-none'}`}
      >
        {/* The chrome bar: 48px. `pl-17.5` clears the Menu button's column — its
            8px inset, its ~54px box and a gap — which the launchpad keeps too. */}
        <div className="flex h-12 items-center gap-2 pr-2 pl-17.5">
          <div className="relative flex h-9 min-w-0 flex-1 items-center">
            <div className="intro-reveal flex min-w-0 flex-1" style={revealStep(0)}>
              {context}
            </div>
            {STRIP_PHASES.has(intro) && <IntroStrip />}
          </div>
          {selection}
          {/* 32px square — `IconButton md` is `p-1.5` around a 20px glyph. */}
          <div className="intro-reveal shrink-0" style={revealStep(2)}>
            <IconButton label={refreshLabel} onClick={onRefresh}>
              <Icon type="refresh" size="md" />
            </IconButton>
          </div>
        </div>
        {/* The path line: 36px — a 32px field and a 4px foot. */}
        <div className="h-9 px-2 pb-1">
          <div className="intro-reveal" style={revealStep(1)}>
            <PathLine {...shown} back={back} fading={fading} />
          </div>
        </div>
        {banner}
      </div>
      {menu}
      {/* Above the menu (`z-10`), so the Menu button stays in place and clickable
          while it is open. Centred in the 48px bar. */}
      <div className="absolute top-1 left-2 z-20">{trigger}</div>
    </div>
  );
};

export default PanelTop;
