/**
 * @module sidepanel/components/shared/PageHeader
 * @description Top-of-view header bar — title with optional subtitle, status badge, leading
 * back affordance, breadcrumb trail, trailing actions, and an expanding identity region.
 *
 * All leading-slot props (`onBack`, `leading`, `breadcrumbs`) are additive, so a
 * tab using {@link sidepanel/hooks/useViewStack.useViewStack} keeps **one**
 * header mounted and swaps its contents as views are pushed and popped.
 *
 * {@link PageHeaderProps.identity} makes this the single place the entity you
 * are browsing is described, so a detail view does not open with a card
 * repeating the title. This component owns chrome only — it never learns what a
 * group or a user is; tabs pass an opaque node, normally an
 * {@link sidepanel/components/shared/EntityIdentity.EntityIdentity}.
 *
 * Only the identity region crossfades: the `<h1>`, its badge and the breadcrumbs
 * update synchronously, because holding an outgoing headline on screen while the
 * incoming one mounts would put two `<h1>`s in the tree mid-transition.
 */
import React, { useEffect, useRef, useState } from 'react';
import Icon from '../shared/Icon';
import IconButton from './IconButton';
import Badge, { type BadgeVariant } from './Badge';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { usePublishedHeight } from '../../hooks/usePublishedHeight';
import { useStuck } from '../../hooks/useStuck';

/**
 * How long the outgoing identity is held before the incoming one replaces it.
 * Hand-kept mirror of `--dur-move`, with no lint gate: the region collapses to
 * `0fr` over that duration while the old content fades over the shorter
 * `--dur-quick`, so the swap lands exactly as the region reaches zero height.
 */
const SWAP_MS = 220;

interface PageHeaderProps {
  /** Page/section heading. */
  title: string;
  /** Optional secondary line under the title. */
  subtitle?: string;
  /**
   * Optional trailing action node(s), right-aligned (e.g. a {@link Button} or an
   * {@link OpenInOktaLink}). Shares the trailing cluster with
   * {@link PageHeaderProps.badge}, which sits to their left.
   */
  actions?: React.ReactNode;
  /**
   * Optional node parked in the **bottom-right corner** of the header, below
   * {@link PageHeaderProps.actions} — today the working-set pin. A separate slot
   * because `actions` holds the page's verbs and a small convenience among them
   * would read as one. In flow, not absolutely positioned.
   */
  cornerAction?: React.ReactNode;
  /**
   * Optional back handler. When set, a leading chevron-left {@link IconButton} is
   * rendered before the title. Pass `undefined` at the root of a view stack to
   * hide it. Ignored when {@link PageHeaderProps.leading} is supplied.
   */
  onBack?: () => void;
  /** Accessible name / tooltip for the back button. Defaults to `Back`. */
  backLabel?: string;
  /**
   * Custom node for the leading slot, replacing the default back button (e.g. an
   * avatar or a status glyph). Takes precedence over
   * {@link PageHeaderProps.onBack}.
   */
  leading?: React.ReactNode;
  /**
   * Optional breadcrumb trail rendered above the title — typically a
   * {@link Breadcrumbs} fed from a view stack's `trail`.
   */
  breadcrumbs?: React.ReactNode;
  /**
   * Optional coloured mark rendered in the trailing cluster, immediately before
   * {@link PageHeaderProps.actions}. Defaults to `neutral`.
   *
   * On an **entity-identity rung** (a group or user detail view) this is reserved
   * for the one status that must shout — `danger`. Every calmer status is demoted
   * to a dot-marked `status` fact inside {@link PageHeaderProps.identity}, so the
   * header's height stops depending on how many statuses an entity carries.
   * List-rung callers with no identity region are unaffected.
   */
  badge?: {
    text: string;
    /** Treatment from the canonical shared {@link BadgeVariant} vocabulary. */
    variant?: BadgeVariant;
  };
  /**
   * Optional identity region rendered below the title, expanding and collapsing with its
   * own content. Pass `undefined` on a rung with no entity (a list, a search) and the
   * region closes to nothing.
   */
  identity?: React.ReactNode;
  /**
   * Stable key for whatever {@link PageHeaderProps.identity} describes — normally the
   * entity's Okta id.
   *
   * A **changed** key means a different entity and plays the crossfade. An
   * **unchanged** key means the same entity's data refreshed and swaps silently.
   */
  identityKey?: string;
  /**
   * Pin the header below the tab rail as the page scrolls under it, collapsing the
   * identity region so the title, its badge and the back button stay on screen through a
   * long list. Defaults to `false`, which leaves the header scrolling away as before.
   *
   * Pass the tab's `isActive`, not a bare `true`: a hidden panel is
   * `display: none`, so its sentinel never intersects and the header would report
   * itself permanently pinned and publish a stale height.
   */
  sticky?: boolean;
}

/** Standardized header bar rendered at the top of a tab/view. */
const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  actions,
  cornerAction,
  badge,
  onBack,
  backLabel = 'Back',
  leading,
  breadcrumbs,
  identity,
  identityKey,
  sticky = false,
}) => {
  const reduced = useReducedMotion();
  const headerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const pinned = useStuck(sentinelRef, headerRef, sticky);

  // The action strip parks beneath this header, so it needs the header's current
  // height — including mid-collapse, which keeps the two flush as the region shuts.
  usePublishedHeight(headerRef, '--header-h', {
    scopeSelector: '[data-header-scope]',
    enabled: sticky,
  });

  // The outgoing identity has to survive its own fade, so it is held in state while
  // the incoming one waits. `latest` reaches the current node from the swap timer
  // without being an effect dependency — `identity` is a fresh element every render,
  // so depending on it would re-arm the timer continuously.
  const latest = useRef(identity);
  useEffect(() => {
    latest.current = identity;
  });

  const [held, setHeld] = useState<{ key: string | undefined; node: React.ReactNode }>({
    key: identityKey,
    node: identity,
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

  const leadingNode =
    leading ??
    (onBack ? (
      <IconButton label={backLabel} variant="subtle" onClick={onBack}>
        <Icon type="chevron-left" size="md" />
      </IconButton>
    ) : null);

  // While fading, the frozen outgoing node stays on screen; otherwise the live one does, so
  // a same-entity data refresh is reflected without waiting on any timer.
  const shownIdentity = fading ? held.node : identity;
  const regionOpen = Boolean(shownIdentity) && !fading && !pinned;

  const hasRegion = Boolean(identity) || fading;
  const align = hasRegion ? 'items-start' : 'items-center';

  return (
    <>
      {/*
        Zero-height sentinel in normal flow: once it scrolls past the line the header
        sticks to, the header is pinned. See `useStuck`.
      */}
      {sticky && <div ref={sentinelRef} aria-hidden="true" className="h-0" />}
      <div ref={headerRef} className={`bg-white ${sticky ? 'sticky top-0 z-20' : ''}`}>
        <div className={`px-(--sp-gutter) py-(--sp-card) flex ${align} justify-between gap-4`}>
          <div className={`flex-1 min-w-0 flex ${align} gap-2`}>
            {leadingNode && <div className="shrink-0">{leadingNode}</div>}
            <div className="flex-1 min-w-0">
              {breadcrumbs && <div className="mb-1">{breadcrumbs}</div>}
              <h1
                className="text-lg font-semibold text-neutral-900"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {title}
              </h1>
              {/*
                The subtitle collapses when the header pins, through the same
                `.disclose` grid the identity region uses — a list rung has no
                identity region, so without this its header pins at full height.
              */}
              {subtitle && (
                <div className="disclose" data-open={pinned ? 'false' : 'true'}>
                  <div>
                    <p className="mt-0.5 text-sm text-neutral-600">{subtitle}</p>
                  </div>
                </div>
              )}

              {/*
              Inside the title column rather than below the whole row, so the lines align
              with the title instead of with the back button. `.disclose` needs exactly one
              child carrying the clipping; the padded content is that child's child, which
              is also why its `mt-2` cannot add height while the region is closed.
            */}
              {hasRegion && (
                <div className="disclose" data-open={regionOpen ? 'true' : 'false'}>
                  <div>
                    <div
                      className={`mt-2 transition-opacity duration-(--dur-quick) ${
                        fading ? 'opacity-0 ease-exit' : 'opacity-100 ease-entrance'
                      }`}
                    >
                      {shownIdentity}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
          {/*
            The badge is a trailing mark, not part of the title: at 360px a badge
            beside the `<h1>` pushes a long entity name onto a third line.
          */}
          {(badge || actions || cornerAction) && (
            <div
              className={`shrink-0 flex flex-col items-end gap-2 ${hasRegion ? 'self-stretch' : ''}`}
            >
              {(badge || actions) && (
                <div className="flex items-center gap-2">
                  {badge && <Badge variant={badge.variant}>{badge.text}</Badge>}
                  {actions}
                </div>
              )}
              {/*
                `mt-auto` parks this in the corner: with an identity region the
                column is stretched to the header's full height and the margin
                pushes the node down; without one the margin collapses.
              */}
              {cornerAction && <div className="mt-auto">{cornerAction}</div>}
            </div>
          )}
        </div>
      </div>
    </>
  );
};

export default PageHeader;
