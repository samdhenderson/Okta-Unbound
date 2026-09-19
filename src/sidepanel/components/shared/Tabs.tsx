/**
 * @module sidepanel/components/shared/Tabs
 * @description Accessible tab bar with `underline` and `rail` variants.
 *
 * Renders the tab strip only — callers own the panels and toggle them on the active
 * key. Implements the ARIA tablist pattern (`role="tablist"`/`role="tab"`,
 * `aria-selected`, roving `tabindex`) with Left/Right/Home/End keyboard navigation
 * and automatic activation.
 *
 * A tab may carry an `icon` and a `count` badge, whose zero can be suppressed for a
 * count reporting a finding rather than a size (`countDisplay`).
 *
 * The `rail` variant is the side panel's top-level navigation: inactive tabs are
 * icon-only and the active tab's label unfurls, which is what lets nine sections fit
 * a panel draggable down to 360px. It shares the tablist semantics, roving tabindex
 * and keyboard handling verbatim. Its overflow affordances are measured by
 * {@link sidepanel/hooks/useTabRail.useTabRail}, and its slide and label unfurl are
 * sequenced — see that hook's header.
 */
import React, { useRef } from 'react';
import Icon, { type IconType } from '../shared/Icon';
import StableWidth from './StableWidth';
import Tooltip, { type TooltipTriggerProps } from './Tooltip';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTabRail } from '../../hooks/useTabRail';

/** A single tab descriptor. */
export interface TabItem {
  /** Stable identity for the tab; matched against `activeKey`. */
  key: string;
  /**
   * Visible label. Under the `rail` variant this is also the tab's `aria-label`
   * and its `Tooltip` text, so it is the accessible name whether or not the label
   * is currently unfurled.
   *
   * @remarks Because `aria-label` overrides an element's contents, a rail tab's
   * `count` badge is **not** part of its accessible name. If counts are ever shown
   * on the rail, the `aria-label` must become `` `${label}, ${count}` ``.
   */
  label: string;
  /** Optional count rendered as a small badge after the label. */
  count?: number;
  /**
   * How a `count` of `0` is presented. `always` (the default) badges it, right for a
   * count stating a size. `nonzero` suppresses the badge, for a count stating a
   * finding — "0 differences" is nothing to report.
   *
   * Under `nonzero` the badge's slot is held open at two digits from first render
   * ({@link StableWidth}); such a count arrives with a fetch, and without the
   * reservation three badges landing at once shove three labels sideways (`D-053e`).
   */
  countDisplay?: TabCountDisplay;
  /**
   * Glyph from the shared {@link IconType} registry, rendered before the label in
   * every variant. Under `rail` the icon is the whole target until the tab is
   * selected, so a rail tab without one keeps a permanently visible label rather
   * than rendering as an empty target.
   */
  icon?: IconType;
}

/**
 * Whether a tab's `count` badge appears when the count is `0`. See
 * {@link TabItem.countDisplay}.
 */
export type TabCountDisplay = 'always' | 'nonzero';

/** Visual treatment for the tab strip. */
export type TabsVariant = 'underline' | 'rail';

/** Props for {@link Tabs}. */
interface TabsProps {
  /** Tabs to render, in display order. */
  tabs: TabItem[];
  /** Key of the currently selected tab. */
  activeKey: string;
  /** Invoked with the newly selected tab key. */
  onChange: (key: string) => void;
  /**
   * `underline` (default) for section navigation; `rail` for icon-first primary
   * navigation that must survive a narrow panel.
   */
  variant?: TabsVariant;
  /** Accessible label for the tablist (e.g. "User profile sections"). */
  ariaLabel?: string;
  /** Extra classes merged onto the tablist container. */
  className?: string;
}

const HEADING_FONT = { fontFamily: 'var(--font-heading)' };

/**
 * Container classes per variant. The rail hides its scrollbar and carries
 * `mask-image` edge fades keyed off the `data-overflow` attribute, so scrolling
 * never writes a style; `black`/`transparent` there are mask alpha stops, not
 * colors.
 *
 * The rail has no border of its own — it is one band of the top-chrome slab, and
 * `TabNavigation`'s `<nav>` carries that slab's single closing rule. `underline`
 * keeps its border, which is the indicator's own track.
 */
const listClassesByVariant: Record<TabsVariant, string> = {
  underline:
    'flex items-center gap-1 border-b border-neutral-200 overflow-x-auto overflow-y-hidden',
  rail:
    'relative flex items-center gap-0.5 pb-1.5 overflow-x-auto overflow-y-hidden ' +
    '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden ' +
    'data-[overflow=start]:[mask-image:linear-gradient(to_right,transparent,black_1.5rem)] ' +
    'data-[overflow=end]:[mask-image:linear-gradient(to_left,transparent,black_1.5rem)] ' +
    'data-[overflow=both]:[mask-image:linear-gradient(to_right,transparent,black_1.5rem,black_calc(100%_-_1.5rem),transparent)]',
};

/**
 * Shared by both variants' tab buttons. Weight and focus are not here: the rail uses
 * an inset ring with body/bold weights, `underline` an outset ring with uniform
 * `font-semibold`, and Tailwind class order in a template string does not decide
 * which of two conflicting utilities wins.
 */
const TAB_BASE = 'relative flex items-center text-xs focus-visible:outline-none';

/** Focus treatment for `underline`: the panel's standard outset ring. */
const RING_FOCUS = 'focus-visible:ring-2 focus-visible:ring-primary';

/**
 * The count pill, shared by every variant; only its colours vary. `tabular-nums` so
 * a ticking count does not twitch inside its own box — the half {@link StableWidth}
 * cannot do for it.
 */
const BADGE_BASE =
  'inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums leading-none';

/** The two-digit floor a `nonzero` count's slot is held open at. */
const BADGE_RESERVE = 'inline-flex min-w-[18px] px-1.5 text-xs leading-none';

/**
 * Accessible tab bar. Selection is controlled by the caller via
 * `activeKey`/`onChange`; only the tab strip is rendered here.
 *
 * @example
 * ```tsx
 * <Tabs
 *   tabs={[{ key: 'account', label: 'Account' }, { key: 'org', label: 'Org' }]}
 *   activeKey={active}
 *   onChange={setActive}
 *   ariaLabel="User profile sections"
 * />
 * ```
 */
const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeKey,
  onChange,
  variant = 'underline',
  ariaLabel,
  className = '',
}) => {
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const isRail = variant === 'rail';
  const reducedMotion = useReducedMotion();

  // The ref is attached only for `rail`, so every effect in the hook short-circuits
  // on a null node for the other variants — no conditional hook, no behavior change.
  const { edge, indicator, sliding } = useTabRail({
    listRef,
    activeKey,
    tabCount: tabs.length,
    reducedMotion,
  });

  // The roving anchor: the one tab in the page's tab order. Normally the selected
  // tab, falling back to the first when `activeKey` matches nothing here — a real
  // state, since the rail has no seat for the rail-hidden sections. Without the
  // fallback every tab carries `tabIndex={-1}` and the whole tablist drops out of
  // the tab order.
  //
  // `aria-selected` is not forced to match: the anchor is focusable, not selected.
  const activeIndex = tabs.findIndex((tab) => tab.key === activeKey);
  const anchorIndex = activeIndex === -1 ? 0 : activeIndex;

  const focusTab = (index: number) => {
    const clamped = (index + tabs.length) % tabs.length;
    const tab = tabs[clamped];
    if (!tab) return;
    onChange(tab.key);
    buttonRefs.current[clamped]?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent, index: number) => {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault();
        focusTab(index + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault();
        focusTab(index - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusTab(0);
        break;
      case 'End':
        event.preventDefault();
        focusTab(tabs.length - 1);
        break;
      default:
        break;
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      ref={isRail ? listRef : undefined}
      data-overflow={isRail ? edge : undefined}
      className={`${listClassesByVariant[variant]} ${className}`}
    >
      {tabs.map((tab, index) => {
        const active = tab.key === activeKey;

        // Uniform `p-2.5`: a collapsed tab is a bare 16px icon, and equal padding on
        // every side makes its box a 36px square, so the hover fill and focus ring
        // sit centred on the glyph rather than drawing a wider-than-tall rectangle
        // around it. The same 10px runs to the label's edge once it unfurls. Active
        // text is `--color-primary-text`; `--color-primary` is the fill hue, which on
        // this rail means the underline and nothing else.
        const railClasses = `${TAB_BASE} shrink-0 rounded-md p-2.5 transition-colors duration-(--dur-instant) focus-visible:inset-ring-2 focus-visible:inset-ring-primary ${
          active
            ? 'text-primary-text font-semibold'
            : 'font-medium text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900'
        }`;

        const tabClasses = isRail
          ? railClasses
          : `${TAB_BASE} ${RING_FOCUS} gap-1.5 whitespace-nowrap px-3 py-2.5 font-semibold border-b-2 transition-colors duration-(--dur-instant) ${
              active
                ? 'text-primary border-primary'
                : 'text-neutral-600 border-transparent hover:text-neutral-900'
            }`;

        const badgeClasses = active
          ? 'bg-primary-light text-primary-text'
          : 'bg-neutral-100 text-neutral-600';

        // A `nonzero` count with nothing to report renders no pill, but the slot
        // stays: such a count lands with a fetch, and three badges arriving at once
        // would shove three labels sideways in one frame (`D-053e`). Two digits are
        // reserved, so a badge landing as `12` does not widen a slot measured at `0`.
        const pillClasses = `${BADGE_BASE} ${badgeClasses}`;
        const badge =
          tab.count === undefined ? null : tab.countDisplay === 'nonzero' ? (
            <StableWidth
              reserve={<span className={BADGE_RESERVE}>00</span>}
              align="center"
              className="ml-0.5 shrink-0"
            >
              {tab.count > 0 && <span className={pillClasses}>{tab.count}</span>}
            </StableWidth>
          ) : (
            <span className={`ml-0.5 ${pillClasses}`}>{tab.count}</span>
          );

        const renderTab = (trigger?: TooltipTriggerProps) => (
          <button
            key={tab.key}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            // Derived from `tab.label` so the visible label and the accessible name
            // cannot drift, and an icon-only tab still has a name. The tooltip below
            // describes; this names.
            aria-label={isRail ? tab.label : undefined}
            tabIndex={index === anchorIndex ? 0 : -1}
            onClick={() => onChange(tab.key)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={tabClasses}
            style={HEADING_FONT}
            {...trigger}
          >
            {isRail && tab.icon ? (
              <>
                <span aria-hidden="true" className="flex shrink-0 items-center">
                  <Icon type={tab.icon} size="sm" />
                </span>
                {/* Label unfurl: a 0fr → 1fr grid column animates to the label's
                    intrinsic width with no measurement. The `--dur-move` delay is
                    phase 2 of `useTabRail`'s sequence, carried by both the collapsing
                    and the unfurling label so they cross over together. Dropped under
                    reduced motion, where the CSS freeze zeroes the duration but not
                    the delay and would leave a label 220ms late. */}
                <span
                  className={`grid transition-[grid-template-columns] duration-(--dur-move) ease-standard ${
                    reducedMotion ? '' : 'delay-(--dur-move)'
                  } ${active ? 'grid-cols-[1fr]' : 'grid-cols-[0fr]'}`}
                >
                  {/* The gap sits on an inner span, not on the grid item: an item's
                      minimum contribution is its *outer* size, so padding on it
                      survives a 0fr column and leaves a collapsed tab 6px wider
                      than its icon — visibly off-centre. Inside the clipped box it
                      collapses with the label. */}
                  <span className="min-w-0 overflow-hidden whitespace-nowrap">
                    <span className="ps-1.5">{tab.label}</span>
                  </span>
                </span>
              </>
            ) : (
              <>
                {/* Decorative: the label is right beside it. */}
                {tab.icon && (
                  <span aria-hidden="true" className="flex shrink-0 items-center">
                    <Icon type={tab.icon} size="sm" />
                  </span>
                )}
                <span>{tab.label}</span>
              </>
            )}
            {badge}
          </button>
        );

        // Only the rail collapses a tab to a glyph, so only it needs a naming chip.
        // `Tooltip` renders no wrapper, keeping these buttons direct children of the
        // tablist — an intervening `<span>` would break `aria-required-children`.
        return isRail ? (
          <Tooltip key={tab.key} label={tab.label}>
            {renderTab}
          </Tooltip>
        ) : (
          renderTab()
        );
      })}
      {isRail && (
        // Inside the scrolling track, so it travels with the tabs and never needs
        // re-measuring on scroll. The transition applies only while `sliding` —
        // phase 1, when the labels' delay holds the strip still. Outside it the
        // geometry tracks a live reflow frame by frame, which a transition would lag
        // behind rather than describe.
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 h-0.5 rounded-full bg-primary ${
            sliding ? 'transition-[left,width] duration-(--dur-move) ease-glide' : ''
          }`}
          style={{ left: indicator.left, width: indicator.width }}
        />
      )}
    </div>
  );
};

export default Tabs;
