/**
 * @module sidepanel/components/panelTop/LaunchpadSpine
 * @description The Menu button and the launchpad's section list as one shape: closed it is the
 * button, and open it grows straight down into a column of every section.
 *
 * @remarks
 * - Open, the column shows every section, glyph over label, in `TAB_DEFS` order, never wider
 *   than the button.
 * - Opening springs the spine's height (`--ease-spine-open`) and each section pops in once the
 *   growing edge passes its slot (`useSpineReveal`). Closing runs it back, lowest section
 *   first. One highlight rests on the section on screen and springs to whichever the pointer or
 *   focus is on.
 * - The sections are a `role="menu"` named "Go to", its items `menuitem`s out of the tab order,
 *   with the section on screen marked `aria-current="page"`.
 * - Up and Down move through the sections and wrap, Home and End jump to the ends, Left crosses
 *   to the search field (`onCrossToSearch`), and Escape and Tab close. Choosing a section goes
 *   there and closes.
 * - While closed the list is `inert`, so nothing hidden in the folded spine can take focus.
 * - A section is a `<div role="menuitem">`, as a `Menu` row is (`docs/components.md`): the menu
 *   moves focus between its items itself, and Enter or Space on one chooses it.
 *
 * @see docs/page-shell.md
 */
import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import Icon from '../shared/Icon';
import MenuTrigger, { type MenuTriggerProps } from './MenuTrigger';
import type { LaunchpadSection } from './launchpadModel';
import { useSpineReveal } from './useSpineReveal';
import type { TabType } from '../../tabs';

/** Props for the launchpad spine. */
export interface LaunchpadSpineProps extends Pick<
  MenuTriggerProps,
  'mark' | 'triggerRef' | 'handlers'
> {
  /** Whether the menu is open: the spine grows and its sections show. */
  open: boolean;
  /** Every section, in display order. */
  sections: ReadonlyArray<LaunchpadSection>;
  /** The section on screen: `aria-current`, and where the highlight rests. */
  currentSection: TabType;
  /** Go to a section. The spine closes the menu afterwards. */
  onSelectSection: (id: TabType) => void;
  /** Close the menu: Escape, Tab, and after a choice. */
  onClose: () => void;
  /** Move focus to the search field, on Left from a section. */
  onCrossToSearch?: () => void;
  /** Ref to the section list, so the menu can focus into it and tell when focus is inside. */
  spineRef?: (element: HTMLElement | null) => void;
}

/** Where a key sends focus within `count` sections from `index`, or `null` for a key the list ignores. */
function nextIndex(key: string, index: number, count: number): number | null {
  if (key === 'ArrowDown') return (index + 1) % count;
  if (key === 'ArrowUp') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/** The launchpad's spine. */
const LaunchpadSpine: React.FC<LaunchpadSpineProps> = ({
  open,
  mark,
  triggerRef,
  handlers,
  sections,
  currentSection,
  onSelectSection,
  onClose,
  onCrossToSearch,
  spineRef,
}) => {
  const menuId = useId();
  const attachReveal = useSpineReveal(open);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [lit, setLit] = useState<TabType | null>(null);
  // A closed spine forgets where the pointer was, so it reopens on the current section.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) setLit(null);
  }
  const shownId = lit ?? currentSection;
  const puckIndex = Math.max(
    0,
    sections.findIndex((section) => section.id === shownId),
  );

  // The draw-in animates `stroke-dashoffset` over a path length of 1, which the
  // shared glyphs do not declare; the spine is the only place it is wanted.
  useLayoutEffect(() => {
    listRef.current
      ?.querySelectorAll('.spine-glyph svg > *')
      .forEach((node) => node.setAttribute('pathLength', '1'));
  }, [sections]);

  const attachList = (element: HTMLDivElement | null) => {
    listRef.current = element;
    spineRef?.(element);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    const index = items.indexOf(event.target as HTMLElement);
    if (index < 0) return;
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowLeft' && onCrossToSearch) {
      event.preventDefault();
      onCrossToSearch();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      items[index]?.click();
      return;
    }
    const next = nextIndex(event.key, index, items.length);
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  };

  return (
    <div
      ref={attachReveal}
      className="launchpad-spine"
      data-open={open || undefined}
      style={{ '--spine-n': sections.length } as React.CSSProperties}
    >
      <div
        aria-hidden="true"
        className="spine-puck"
        style={{ '--puck-i': puckIndex } as React.CSSProperties}
      />
      <div
        ref={attachList}
        id={menuId}
        role="menu"
        aria-label="Go to"
        inert={!open}
        className="spine-items"
        onKeyDown={handleKeyDown}
        onPointerLeave={() => setLit(null)}
      >
        {sections.map((section) => {
          const current = section.id === currentSection;
          return (
            <div
              key={section.id}
              role="menuitem"
              tabIndex={-1}
              data-spine-slot
              data-lit={shownId === section.id || undefined}
              aria-current={current ? 'page' : undefined}
              className="spine-item press"
              onClick={() => {
                onSelectSection(section.id);
                onClose();
              }}
              onPointerEnter={() => setLit(section.id)}
              onFocus={() => setLit(section.id)}
              onBlur={() => setLit((was) => (was === section.id ? null : was))}
            >
              <span className="spine-glyph">
                <Icon type={section.icon} size="md" />
              </span>
              <span className="spine-label">{section.label}</span>
            </div>
          );
        })}
      </div>
      <div className="absolute inset-x-0 top-0">
        <MenuTrigger
          mark={mark}
          expanded={open}
          controls={menuId}
          triggerRef={triggerRef}
          handlers={handlers}
        />
      </div>
    </div>
  );
};

export default LaunchpadSpine;
