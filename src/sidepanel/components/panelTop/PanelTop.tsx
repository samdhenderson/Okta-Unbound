/**
 * @module sidepanel/components/panelTop/PanelTop
 * @description The panel's top chrome: mark, address, selection and Refresh on one white row.
 *
 * Layout only. The mark sits absolutely at the row's leading edge, above the menu
 * overlay, so it stays put — and clickable — while the menu covers everything
 * else. The surface sits above the scroller's sticky bands, so the menu can
 * overlay them, and is mounted by `PanelTopChrome` in place of the old context
 * bar, tab rail and session banner. The address field takes the remaining width with the handoff fold over
 * it; the selection slot and Refresh follow. When the menu opens, the row
 * blurs out and goes `inert`. A changed `addressKey` crossfades the path.
 *
 * The first-run intro is keyed on `intro`: the surface carries it as
 * `data-intro`, the {@link IntroStrip} plays over the address field until the
 * reveal, the address and Refresh fade in at the reveal (`.intro-reveal`), and a
 * tap anywhere on the surface calls `onSkipIntro` — and does nothing else —
 * while it plays.
 *
 * Every live piece arrives as a slot or plain data, so this file knows nothing
 * about Okta, sessions or the view stack. There are no horizontal rules: the only
 * edge is where the white chrome meets the canvas.
 */
import React from 'react';
import { IconButton } from '../shared';
import Icon from '../shared/Icon';
import AddressBar, { type AddressBarProps } from './AddressBar';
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
  AddressBarProps,
  'section' | 'onSectionClick' | 'crumbs' | 'name' | 'id' | 'label'
>;

interface PanelTopProps {
  /** The 48px mark — the launchpad's trigger. Positioned by this component. */
  mark: React.ReactNode;
  /** Where the panel is. Held through the crossfade when {@link PanelTopProps.addressKey} changes. */
  address: PanelTopAddress;
  /**
   * Identity of the place shown — the entity id, or the section key at a root. A
   * change crossfades the path; an unchanged key swaps silently (a refresh).
   */
  addressKey: string;
  /** The session segment, at the address's trailing end. */
  session: React.ReactNode;
  /** The gathered offer chip, when there is one. */
  chip?: React.ReactNode;
  /** The handoff fold, laid over the address field. */
  fold?: React.ReactNode;
  /** The selection control, between the address and Refresh. Omitted at zero. */
  selection?: React.ReactNode;
  /** Re-read whatever the panel is showing. */
  onRefresh: () => void;
  /** Refresh's accessible name and tooltip. Defaults to `Refresh`. */
  refreshLabel?: string;
  /**
   * The launchpad overlay. It positions itself (absolute, from the top) inside
   * this surface and sits below the mark.
   */
  menu?: React.ReactNode;
  /** Whether {@link PanelTopProps.menu} is open — the row beneath blurs out and goes inert. */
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
}

/** The panel's top chrome — see the module description. */
const PanelTop: React.FC<PanelTopProps> = ({
  mark,
  address,
  addressKey,
  session,
  chip,
  fold,
  selection,
  onRefresh,
  refreshLabel = 'Refresh',
  menu,
  menuOpen = false,
  surfaceHandlers,
  intro = 'done',
  onSkipIntro,
}) => {
  const { shown, fading } = useAddressCrossfade(addressKey, address);
  // Captured, and stopped: a tap during the intro only finishes it, so it never
  // also lands on the mark (the launchpad stays shut) or on Refresh.
  const skipOnTap = (event: React.MouseEvent) => {
    event.stopPropagation();
    onSkipIntro?.();
  };

  return (
    // `z-40`: the menu overlays the scroller beneath, so the surface must out-rank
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
        {/* One 48px band: the mark, the address field and Refresh share their top
            and bottom edges. `pl-17.5` clears the mark column — its 12px inset, its
            48px box and a 10px gap. */}
        <div className="flex items-center gap-2.5 py-2 pr-2 pl-17.5">
          <div className="relative min-w-0 flex-1 perspective-[600px]">
            <div className="intro-reveal" style={revealStep(0)}>
              <AddressBar {...shown} chip={chip} session={session} fading={fading} />
            </div>
            {fold}
            {STRIP_PHASES.has(intro) && <IntroStrip />}
          </div>
          {selection}
          {/* 32px wide — `IconButton md` is `p-1.5` around a 20px glyph — and 48px
              tall, so its hover wash spans the band like the field beside it. */}
          <div className="intro-reveal shrink-0" style={revealStep(1)}>
            <IconButton label={refreshLabel} onClick={onRefresh} className="h-12">
              <Icon type="refresh" size="md" />
            </IconButton>
          </div>
        </div>
      </div>
      {menu}
      {/* Above the menu (`z-10`), so the mark stays in place and clickable while it is open. */}
      <div className="absolute top-2 left-3 z-20 size-12">{mark}</div>
    </div>
  );
};

export default PanelTop;
