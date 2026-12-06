/**
 * @module sidepanel/components/shared/Tabs
 * @description The accessible tab bar, in `underline`, `icons` and `spine` variants.
 *
 * @remarks
 * - It renders the tab strip only; callers own the panels and toggle them on the active key.
 *   It implements the ARIA tablist pattern (`role="tablist"`/`role="tab"`, `aria-selected`,
 *   roving `tabindex`) with Left/Right/Up/Down/Home/End keyboard navigation and automatic
 *   activation.
 * - `spine` is a vertical tablist down the left edge of one container (Home's kinds): glyph over
 *   label, every tab one 56px unit, the selected tab a gap in the track whose neighbours draw
 *   the join to the body, and a `foot` slot below the tablist, outside `role="tablist"`, that
 *   fills the rest of the column.
 * - With `panelId` each tab carries a stable id (`tabIdFor` in `./tabIds`) and `aria-controls`,
 *   so the caller's body can be the `tabpanel` labelled by the selected tab.
 * - A tab may carry an `icon` and a `count` badge, whose zero can be suppressed for a count
 *   reporting a finding rather than a size (`countDisplay`).
 * - A tab that cannot be shown right now says why (`unavailableReason`) and stays in the tab
 *   order, so the reason is reachable by keyboard. Selecting it does nothing.
 *
 * @see docs/components.md
 */
import React, { useId, useRef } from 'react';
import Icon, { type IconType } from './Icon';
import StableWidth from './StableWidth';
import Tooltip, { type TooltipTriggerProps } from './Tooltip';
import { tabIdFor } from './tabIds';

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
   * finding, where "0 differences" is nothing to report.
   *
   * Under `nonzero` the badge's slot is held open at two digits from first render
   * ({@link StableWidth}); such a count arrives with a fetch, and without the
   * reservation three badges landing at once shove three labels sideways.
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
export type TabsVariant = 'underline' | 'icons' | 'spine';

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
   * glyphs with a small label beneath each, for choosing a category inside a panel;
   * `spine` for a vertical column of kinds down the left edge of one container.
   */
  variant?: TabsVariant;
  /** Accessible label for the tablist (e.g. "User profile sections"). */
  ariaLabel?: string;
  /** `id` of the element describing the tablist, read when focus enters it. */
  ariaDescribedBy?: string;
  /**
   * The id of the caller's `role="tabpanel"`. With it every tab carries
   * `id={tabIdFor(panelId, key)}` and `aria-controls={panelId}`.
   */
  panelId?: string;
  /**
   * `spine` only: content for the column's foot, below the tablist and outside it.
   * The foot is always rendered (at least one unit tall), so content placed in it
   * takes no layout space of its own. Ignored by the other variants.
   */
  foot?: React.ReactNode;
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
  spine: 'flex flex-col',
};

/** Shared by every variant's tab buttons. */
const TAB_BASE = 'relative flex items-center text-xs focus-visible:outline-none';

/** Focus treatment for `underline`: the panel's standard outset ring. */
const RING_FOCUS = 'focus-visible:ring-2 focus-visible:ring-primary';

/**
 * The spine's corners: the container's `rounded-md` less its 1px border, so a
 * track painted to the edge meets the border's inside curve exactly.
 */
const SPINE_INNER_TL = 'rounded-tl-[calc(var(--radius-md)_-_1px)]';
const SPINE_INNER_BL = 'rounded-bl-[calc(var(--radius-md)_-_1px)]';

/**
 * One spine tab: exactly one 56px unit, glyph over label, an inset focus ring (the
 * container edge never cuts it), and a colour-only transition.
 */
const SPINE_TAB_BASE =
  'relative flex h-14 w-full flex-col items-center justify-center gap-1 text-xs whitespace-nowrap ' +
  'transition-colors duration-(--dur-instant) focus-visible:outline-2 focus-visible:-outline-offset-5 ' +
  'focus-visible:outline-primary';

/**
 * Classes for one spine tab. The selected tab is a gap in the track, with no fill and
 * no divider of its own, and its neighbours draw the join: the tab above closes
 * with a bottom line, the tab below opens with a top line, each turning into the
 * divider on a `rounded-md` shoulder.
 */
function spineTabClasses(index: number, activeIndex: number, unavailable: boolean): string {
  if (index === activeIndex) {
    return `${SPINE_TAB_BASE} border-r border-transparent font-semibold text-neutral-900`;
  }
  const join =
    index === activeIndex - 1
      ? 'border-b border-neutral-200 rounded-br-md'
      : index === activeIndex + 1
        ? 'border-t border-neutral-200 rounded-tr-md'
        : '';
  const corner = index === 0 ? SPINE_INNER_TL : '';
  const tone = unavailable
    ? 'cursor-not-allowed text-neutral-500'
    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900';
  return `${SPINE_TAB_BASE} border-r border-neutral-200 bg-neutral-50 font-medium ${tone} ${join} ${corner}`;
}

/**
 * The count pill; only its colours vary with selection. `tabular-nums` so
 * a ticking count does not twitch inside its own box, the half {@link StableWidth}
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
  ariaDescribedBy,
  panelId,
  foot,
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

  const spine = variant === 'spine';

  const list = (
    <div
      role="tablist"
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      aria-orientation={spine ? 'vertical' : undefined}
      className={
        spine ? listClassesByVariant.spine : `${listClassesByVariant[variant]} ${className}`
      }
    >
      {tabs.map((tab, index) => {
        const active = tab.key === activeKey;

        const tabClasses = spine
          ? spineTabClasses(index, activeIndex, tab.unavailableReason !== undefined)
          : variant === 'icons'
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
        // would shove three labels sideways in one frame. Two digits are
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
            id={panelId ? tabIdFor(panelId, tab.key) : undefined}
            aria-controls={panelId}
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
              <span
                aria-hidden="true"
                className={`flex shrink-0 items-center ${spine && active ? 'text-primary' : ''}`}
              >
                <Icon type={tab.icon} size={variant === 'underline' ? 'sm' : 'md'} />
              </span>
            )}
            {/* `icons` truncates to fit a strip; a spine label never truncates. */}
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

  if (!spine) return list;

  // The column: the tablist, then the foot, which fills the rest of the spine's
  // height and is never shorter than one unit — so the track runs to the bottom
  // corner, the last tab never meets the border, and its join always has a
  // shoulder below. The foot is the track too, so it opens with the join's top
  // line when the last tab is the selected one.
  const lastSelected = activeIndex === tabs.length - 1 && activeIndex !== -1;
  return (
    <div className={`flex w-15 shrink-0 flex-col ${className}`}>
      {list}
      <div
        className={`relative min-h-14 flex-1 border-r border-neutral-200 bg-neutral-50 ${SPINE_INNER_BL} ${
          lastSelected ? 'border-t rounded-tr-md' : ''
        }`}
      >
        {foot}
      </div>
    </div>
  );
};

export default Tabs;
