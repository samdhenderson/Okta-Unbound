/**
 * @module sidepanel/components/shared/Tabs
 * @description Accessible tab bar (`underline` variant).
 *
 * Renders the tab strip only — callers own the panels and toggle them on the active
 * key. Implements the ARIA tablist pattern (`role="tablist"`/`role="tab"`,
 * `aria-selected`, roving `tabindex`) with Left/Right/Home/End keyboard navigation
 * and automatic activation.
 *
 * A tab may carry an `icon` and a `count` badge, whose zero can be suppressed for a
 * count reporting a finding rather than a size (`countDisplay`).
 *
 * A tab that cannot be shown right now says why (`unavailableReason`) and stays in
 * the tab order, so the reason is reachable by keyboard; selecting it does nothing.
 */
import React, { useId, useRef } from 'react';
import Icon, { type IconType } from './Icon';
import StableWidth from './StableWidth';
import Tooltip, { type TooltipTriggerProps } from './Tooltip';

/** A single tab descriptor. */
export interface TabItem {
  /** Stable identity for the tab; matched against `activeKey`. */
  key: string;
  /** Visible label, and with any `count` badge the tab's accessible name. */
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
   * Glyph from the shared {@link IconType} registry, rendered before the label.
   * Decorative: the label beside it names the tab.
   */
  icon?: IconType;
  /**
   * What the `icons` variant's hover and focus chip says: a few words naming what
   * the tab holds. Ignored by `underline`, whose visible label already does.
   */
  tooltip?: string;
  /**
   * Why this tab cannot be selected right now. The tab stays focusable and reads
   * `aria-disabled`, with the reason as its accessible description and tooltip;
   * clicking it, or arrowing onto it, leaves the selection where it was.
   */
  unavailableReason?: string;
}

/**
 * Whether a tab's `count` badge appears when the count is `0`. See
 * {@link TabItem.countDisplay}.
 */
export type TabCountDisplay = 'always' | 'nonzero';

/** Visual treatment for the tab strip. */
export type TabsVariant = 'underline' | 'icons';

/** Props for {@link Tabs}. */
interface TabsProps {
  /** Tabs to render, in display order. */
  tabs: TabItem[];
  /** Key of the currently selected tab. */
  activeKey: string;
  /** Invoked with the newly selected tab key. */
  onChange: (key: string) => void;
  /**
   * `underline` (default) for section navigation; `icons` for a compact strip of
   * glyphs with a small label beneath each, for choosing a category inside a panel.
   */
  variant?: TabsVariant;
  /** Accessible label for the tablist (e.g. "User profile sections"). */
  ariaLabel?: string;
  /** Extra classes merged onto the tablist container. */
  className?: string;
}

const HEADING_FONT = { fontFamily: 'var(--font-heading)' };

/**
 * Container classes per variant. `underline` keeps its border, which is the
 * indicator's own track.
 */
const listClassesByVariant: Record<TabsVariant, string> = {
  underline:
    'flex items-center gap-1 border-b border-neutral-200 overflow-x-auto overflow-y-hidden',
  icons: 'flex items-stretch gap-1',
};

/** Shared by every variant's tab buttons. */
const TAB_BASE = 'relative flex items-center text-xs focus-visible:outline-none';

/** Focus treatment for `underline`: the panel's standard outset ring. */
const RING_FOCUS = 'focus-visible:ring-2 focus-visible:ring-primary';

/**
 * The count pill; only its colours vary with selection. `tabular-nums` so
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
  const baseId = useId();

  // The roving anchor: the one tab in the page's tab order. Normally the selected
  // tab, falling back to the first when `activeKey` matches nothing here. Without
  // the fallback every tab carries `tabIndex={-1}` and the whole tablist drops out
  // of the tab order.
  //
  // `aria-selected` is not forced to match: the anchor is focusable, not selected.
  const activeIndex = tabs.findIndex((tab) => tab.key === activeKey);
  const anchorIndex = activeIndex === -1 ? 0 : activeIndex;

  const focusTab = (index: number) => {
    const clamped = (index + tabs.length) % tabs.length;
    const tab = tabs[clamped];
    if (!tab) return;
    if (!tab.unavailableReason) onChange(tab.key);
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
      className={`${listClassesByVariant[variant]} ${className}`}
    >
      {tabs.map((tab, index) => {
        const active = tab.key === activeKey;

        const tabClasses =
          variant === 'icons'
            ? `${TAB_BASE} ${RING_FOCUS} min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-md px-1 py-1.5 font-semibold transition-colors duration-(--dur-instant) ${
                active
                  ? 'bg-primary-light text-primary-text'
                  : tab.unavailableReason
                    ? 'cursor-not-allowed text-neutral-500'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
              }`
            : `${TAB_BASE} ${RING_FOCUS} gap-1.5 whitespace-nowrap px-3 py-2.5 font-semibold border-b-2 transition-colors duration-(--dur-instant) ${
                active
                  ? 'text-primary border-primary'
                  : tab.unavailableReason
                    ? 'cursor-not-allowed text-neutral-500 border-transparent'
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

        const reasonId = tab.unavailableReason ? `${baseId}-${tab.key}-why` : undefined;

        const renderButton = (trigger?: TooltipTriggerProps) => (
          <button
            key={tab.key}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={index === anchorIndex ? 0 : -1}
            aria-disabled={tab.unavailableReason ? true : undefined}
            aria-describedby={
              [reasonId, trigger?.['aria-describedby']].filter(Boolean).join(' ') || undefined
            }
            title={tab.unavailableReason}
            {...(trigger && {
              onPointerEnter: trigger.onPointerEnter,
              onPointerLeave: trigger.onPointerLeave,
              onFocus: trigger.onFocus,
              onBlur: trigger.onBlur,
            })}
            onClick={() => {
              if (!tab.unavailableReason) onChange(tab.key);
            }}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={tabClasses}
            style={HEADING_FONT}
          >
            {/* Decorative: the label is right beside it. */}
            {tab.icon && (
              <span aria-hidden="true" className="flex shrink-0 items-center">
                <Icon type={tab.icon} size={variant === 'icons' ? 'md' : 'sm'} />
              </span>
            )}
            <span className={variant === 'icons' ? 'max-w-full truncate' : undefined}>
              {tab.label}
            </span>
            {variant === 'underline' && badge}
            {reasonId && (
              // Hidden: out of the tab's name, still its description.
              <span id={reasonId} hidden>
                {tab.unavailableReason}
              </span>
            )}
          </button>
        );

        if (variant === 'icons' && tab.tooltip) {
          return (
            <Tooltip key={tab.key} label={tab.tooltip}>
              {(trigger) => renderButton(trigger)}
            </Tooltip>
          );
        }
        return renderButton();
      })}
    </div>
  );
};

export default Tabs;
