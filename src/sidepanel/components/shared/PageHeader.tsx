/**
 * @module sidepanel/components/shared/PageHeader
 * @description The rung's summary: the slimmed header under the panel's address bar. It says
 * only what the address does not, which is an entity's summary (status, kind, counts, a
 * notice) from its {@link sidepanel/components/shared/identityDescriptor.EntityIdentityDescriptor},
 * or a one-line data subtitle (names, counts) on a rung with no entity. Nothing in it truncates.
 *
 * @remarks
 * - It renders no title, badge, back button, breadcrumbs or verbs. Its `title` is a visually
 *   hidden `<h1>`.
 * - A tab using {@link sidepanel/hooks/useViewStack.useViewStack} keeps one header mounted and
 *   swaps its contents as views are pushed and popped. The summary crossfades on a change of
 *   entity and swap silently on a refresh.
 * - Given a {@link PageHeaderProps.tabId} and {@link PageHeaderProps.isActive}, it publishes
 *   its rung's address (section, trail, entity name, id and link) to
 *   {@link sidepanel/contexts/PanelAddressContext.usePublishAddress}, which is what the address
 *   bar renders. Without a provider that is a no-op.
 * - Sticky, it pins to the top of the scroller, collapses, and publishes its measured height as
 *   `--header-h` for the action strip to dock under. Its bottom border is counted in it, and a
 *   docked strip covers that border with its own.
 * - While pinned it floors its tab's panel
 *   ({@link sidepanel/hooks/usePinFloor.usePinFloor}), so the collapse can never shorten the
 *   page back above the line it pinned at.
 *
 * @see docs/page-shell.md
 */
import React, { useEffect, useRef, useState } from 'react';
import HeaderSummary from './HeaderSummary';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { usePinFloor } from '../../hooks/usePinFloor';
import { usePublishedHeight } from '../../hooks/usePublishedHeight';
import { useStuck } from '../../hooks/useStuck';
import { usePublishAddress } from '../../contexts/PanelAddressContext';
import type { TabType } from '../../tabs';
import { isSummaryEmpty, type EntityIdentityDescriptor } from './identityDescriptor';
import { pageAddress, type PageAddressCrumb } from './pageAddress';

/**
 * How long the outgoing identity is held before the incoming one replaces it.
 * Hand-kept mirror of `--dur-move`, with no lint gate: the region collapses to
 * `0fr` over that duration while the old content fades over the shorter
 * `--dur-quick`, so the swap lands exactly as the region reaches zero height.
 */
const SWAP_MS = 220;

interface PageHeaderProps {
  /**
   * What the rung is: the section, the entity's name, or a pushed view's own name. Rendered as
   * a visually hidden `<h1>`: the panel's address bar shows the name, and this keeps one
   * level-1 heading per rung for assistive tech.
   */
  title: string;
  /**
   * A one-line fact about a rung with no entity, such as the names a comparison holds or a
   * count of what is loaded. Only data the rung holds: a section root states no blurb. Not
   * rendered when {@link PageHeaderProps.descriptor} is set: an entity is described by its summary.
   */
  subtitle?: string;
  /**
   * The rung's entity, when it describes one. Its `summary` renders through
   * `HeaderSummary`, and its `key` drives
   * the crossfade: a changed key means a different entity and animates, an
   * unchanged key means the same entity's data refreshed and swaps silently. Its
   * name, id and link are published to the panel's address.
   */
  descriptor?: EntityIdentityDescriptor;
  /**
   * Pin the header to the top of the scroller as the page scrolls under it,
   * collapsing its summary so the action strip docks beneath a zero-height band.
   * Defaults to `false`, which leaves the header scrolling away.
   *
   * Pass the tab's `isActive`, not a bare `true`: a hidden panel is
   * `display: none`, so its sentinel never intersects and the header would report
   * itself permanently pinned and publish a stale height.
   */
  sticky?: boolean;
  /**
   * The tab this header belongs to. With {@link PageHeaderProps.isActive}, turns on
   * publishing the rung's address; omitted, the header publishes nothing.
   */
  tabId?: TabType;
  /**
   * Whether this header's tab is the visible one. Only the active tab's header
   * publishes its address, because every tab stays mounted and a bare `true` would let a
   * hidden tab overwrite the visible one's. Defaults to `false`.
   */
  isActive?: boolean;
  /**
   * The view stack's full trail, root-first with the current view last. Published
   * as the address's trail, current-view name and pop-to-root; it does not render.
   */
  trail?: ReadonlyArray<PageAddressCrumb>;
  /**
   * Pops one level up the tab's view stack; absent at the root. Published as the
   * address's way up. The header itself renders no back control.
   */
  onBack?: () => void;
}

/** The rung's summary: what the address bar does not already say. */
const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  descriptor,
  sticky = false,
  tabId,
  isActive = false,
  trail,
  onBack,
}) => {
  usePublishAddress(tabId ? pageAddress({ tabId, descriptor, trail, onBack }) : null, isActive);

  const reduced = useReducedMotion();
  const headerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const pinned = useStuck(sentinelRef, headerRef, sticky);
  // Pinning collapses the summary, and the page loses that height. The floor keeps a page
  // that only just overflows from being shortened back above the pin line — which would
  // un-pin the header, re-expand it, and loop on every wheel tick.
  usePinFloor(sentinelRef, headerRef, {
    pinned,
    rung: [title, descriptor?.key ?? '', trail?.at(-1)?.key ?? ''].join('\u0000'),
    scopeSelector: '[data-header-scope]',
  });

  // The action strip parks beneath this header, so it needs the header's current
  // height — including mid-collapse, which keeps the two flush as the summary shuts.
  usePublishedHeight(headerRef, '--header-h', {
    scopeSelector: '[data-header-scope]',
    enabled: sticky,
  });

  const identityKey = descriptor?.key;
  const summary =
    descriptor && !isSummaryEmpty(descriptor.summary) ? (
      <HeaderSummary summary={descriptor.summary} />
    ) : undefined;

  // The outgoing summary has to survive its own fade, so it is held in state
  // while the incoming one waits. `latest` reaches the current node from the swap
  // timer without being an effect dependency — `summary` is a fresh element every
  // render, so depending on it would re-arm the timer continuously.
  const latest = useRef(summary);
  useEffect(() => {
    latest.current = summary;
  });

  const [held, setHeld] = useState<{ key: string | undefined; node: React.ReactNode }>({
    key: identityKey,
    node: summary,
  });
  const [fading, setFading] = useState(false);

  // Adjusting state during render on a prop change: React re-renders immediately
  // without committing the intermediate frame.
  if (held.key !== identityKey && !fading) {
    setHeld({ key: identityKey, node: held.node });
    setFading(true);
  }

  useEffect(() => {
    if (!fading) return;
    // `held.key` was already advanced to the incoming key when the fade started, so only
    // the node needs catching up. If the key changed *again* mid-fade, the render-time
    // guard sees the mismatch on the next pass and chains a second fade.
    const finish = () => {
      setHeld((prev) => ({ key: prev.key, node: latest.current }));
      setFading(false);
    };
    if (reduced) {
      finish();
      return;
    }
    const timer = window.setTimeout(finish, SWAP_MS);
    return () => window.clearTimeout(timer);
  }, [fading, reduced]);

  // While fading, the frozen outgoing node stays on screen; otherwise the live one does, so
  // a same-entity data refresh is reflected without waiting on any timer.
  const shownSummary = fading ? held.node : summary;
  const regionOpen = Boolean(shownSummary) && !fading && !pinned;
  const hasRegion = Boolean(summary) || fading;
  const blurb = descriptor ? undefined : subtitle;

  return (
    <>
      {/*
        Zero-height sentinel in normal flow: once it scrolls past the line the header
        sticks to, the header is pinned. See `useStuck`.
      */}
      {sticky && <div ref={sentinelRef} aria-hidden="true" className="h-0" />}
      {/*
        The bottom border is the strip's: same width, same colour. A docked strip paints over
        it (`.dock-band` in tailwind.css), so a merged header and strip close on one rule.
      */}
      <div
        ref={headerRef}
        className={`border-b border-neutral-200 bg-white ${sticky ? 'sticky top-0 z-20' : ''}`}
      >
        {/*
          `.intro-reveal`: during the first-run intro the summary waits hidden and
          fades in two steps after the panel top's address (`--i: 2`). Inert at rest.
        */}
        <div className="intro-reveal px-(--sp-gutter)" style={{ '--i': 2 } as React.CSSProperties}>
          <h1 className="sr-only">{title}</h1>
          {/*
            Both the blurb and the summary collapse when the header pins, through the
            `.disclose` grid. `.disclose` needs exactly one child carrying the
            clipping; the padded content is that child's child, which is why its
            padding cannot add height while the region is closed.
          */}
          {blurb && (
            <div className="disclose" data-open={pinned ? 'false' : 'true'}>
              <div>
                <p className="pb-3.5 text-[13px] leading-4.5 text-neutral-600">{blurb}</p>
              </div>
            </div>
          )}
          {hasRegion && (
            <div className="disclose" data-open={regionOpen ? 'true' : 'false'}>
              <div>
                <div
                  className={`pt-1 pb-3.5 transition-opacity duration-(--dur-quick) ${
                    fading ? 'opacity-0 ease-exit' : 'opacity-100 ease-entrance'
                  }`}
                >
                  {shownSummary}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
};

export default PageHeader;
