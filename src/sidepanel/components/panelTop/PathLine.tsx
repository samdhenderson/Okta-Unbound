/**
 * @module sidepanel/components/panelTop/PathLine
 * @description The path field on the panel top's first row: where the panel is, and the way
 * back. It reads `[Back] Section › [crumbs ›] Entity [id]`.
 *
 * @remarks
 * - Takes plain data. The caller resolves the view stack and the panel's history.
 * - It describes what you are browsing, never the live Okta tab. The Okta context on the row
 *   beneath describes the tab.
 * - Back is omitted, not disabled, when there is nowhere to go back to. It is named for where
 *   it goes (`Back to Engineering`).
 * - With a `switcher`, the section label and a small filled caret are one control that grows
 *   the field open, inside its own outline, into the section switcher
 *   ({@link module:sidepanel/components/panelTop/SectionSwitcher}). The field overlays what sits
 *   below it, so the chrome's height never changes. Without one, the label goes up to the root.
 * - Every crumb goes back up to its level. The entity takes the width that is left and is cut
 *   at its end.
 * - Past one intermediate level, the rest fold into an "N more levels" `Menu`, each entry going
 *   back to its level. When the entity's name is still cut with one level showing, that level
 *   folds too ({@link module:sidepanel/components/panelTop/usePathFold}).
 * - The entity's id trails the field as the word "ID" and a copy glyph. Click copies the whole
 *   id, which is never shown cut short.
 *
 * @see docs/page-shell.md
 */
import React, { useId, useRef, useState } from 'react';
import { IconButton, Menu, MenuButton, TextLink } from '../shared';
import Icon from '../shared/Icon';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';
import type { TabType } from '../../tabs';
import { usePathFold } from './usePathFold';
import SectionSwitcher from './SectionSwitcher';
import type { SwitcherRow } from './sectionSwitcherModel';

/** One intermediate level between the section and the entity. */
export interface PathCrumb {
  /** Stable React key. */
  key: string;
  /** Visible label. */
  label: string;
  /** Go back to this level. */
  onSelect: () => void;
}

/** Back, as the path field draws it. */
export interface PathBack {
  /** Where Back goes, the place's name. The control is named `Back to <label>`. */
  label: string;
  /** Go there. */
  onBack: () => void;
}

/** The section switcher, as the path field draws it. */
export interface PathSwitcher {
  /** One row per section. */
  rows: SwitcherRow[];
  /** Go to a section's root. */
  onGoToRoot: (tab: TabType) => void;
  /** Go back to where a section's tab was left. */
  onResume: (tab: TabType) => void;
}

/** Props for {@link PathLine}. */
export interface PathLineProps {
  /** The section's label, such as `Groups` or `Users`. Always shown. */
  section: string;
  /**
   * Go back to the section's root. Wired only while an entity is open, and only
   * without a {@link PathLineProps.switcher}, whose current row is then the way up.
   * At the root the label is the current page and is not a control.
   */
  onSectionClick?: () => void;
  /** The section switcher. Given, the section label opens it. */
  switcher?: PathSwitcher;
  /** Levels between the section and the entity, root-first. */
  crumbs?: PathCrumb[];
  /** The open entity's display name. Omit at a section root. */
  name?: string;
  /** The open entity's id, trailing the field and copied on click. */
  id?: string;
  /** The panel's Back. Omitted when there is nowhere to go back to. */
  back?: PathBack | null;
  /**
   * The path's landmark name. `Address` in the panel, which draws one; a page
   * drawing several (the guide's frames) names each, since axe requires
   * landmarks of one role to be told apart.
   */
  label?: string;
  /**
   * Fade the path and id out, the first half of a navigation crossfade. The field and Back
   * stay put.
   */
  fading?: boolean;
}

/** The chevron between path segments. Decoration, so hidden from assistive tech. */
const Separator: React.FC = () => (
  <Icon type="chevron-right" size="xs" className="shrink-0 text-neutral-500" />
);

/** "ID" and a copy glyph, copying the whole id and swapping to a confirmation after. */
const IdCopy: React.FC<{ id: string }> = ({ id }) => {
  const { copied, copy } = useCopyToClipboard();
  return (
    <TextLink
      tone="muted"
      size="sm"
      weight="regular"
      onClick={() => copy(id)}
      title="Copy ID"
      className="mx-2 shrink-0 gap-1"
    >
      {copied ? (
        <span className="inline-flex items-center gap-1 text-xs text-success-text">
          <Icon type="check" size="sm" />
          Copied
        </span>
      ) : (
        <>
          {/* Named "Copy ID": the visible word is part of the name. */}
          <span className="sr-only">Copy</span> <span className="text-xs">ID</span>
          <Icon type="clipboard" size="sm" className="shrink-0" />
        </>
      )}
    </TextLink>
  );
};

/** The "⋯" over the hidden levels, and the menu listing them. */
const HiddenLevels: React.FC<{ crumbs: PathCrumb[] }> = ({ crumbs }) => {
  const [open, setOpen] = useState(false);
  const trigger = useRef<React.ComponentRef<'button'>>(null);
  const menuId = useId();
  const label = crumbs.length === 1 ? '1 more level' : `${crumbs.length} more levels`;
  return (
    <li className="flex shrink-0 items-center gap-1.5">
      <Separator />
      <MenuButton
        label={label}
        open={open}
        onOpenChange={setOpen}
        menuId={menuId}
        buttonRef={trigger}
      />
      {/* Below the whole field, over the scroller: the panel top is `z-40`. */}
      <div className="absolute inset-x-0 top-full z-30 flex">
        <Menu
          id={menuId}
          open={open}
          onClose={() => setOpen(false)}
          returnFocusTo={trigger}
          label="Hidden levels"
          align="start"
          items={crumbs.map((crumb) => ({
            id: crumb.key,
            label: crumb.label,
            onSelect: crumb.onSelect,
          }))}
        />
      </div>
    </li>
  );
};

/** The crumbs kept on show, with the hidden middle folded into one entry. */
function visibleCrumbs(crumbs: PathCrumb[], keep: number): (PathCrumb | { hidden: PathCrumb[] })[] {
  if (crumbs.length <= keep) return crumbs;
  return [...crumbs.slice(0, keep), { hidden: crumbs.slice(keep) }];
}

/** The section label as the switcher's trigger: the word, then a small filled caret. */
const SwitcherTrigger: React.FC<{
  section: string;
  atRoot: boolean;
  open: boolean;
  controls: string;
  onToggle: () => void;
  buttonRef: React.Ref<React.ComponentRef<'button'>>;
}> = ({ section, atRoot, open, controls, onToggle, buttonRef }) => (
  <TextLink
    tone="neutral"
    weight={atRoot ? 'semibold' : 'regular'}
    size="sm"
    onClick={onToggle}
    ariaLabel={`${section}: switch section`}
    expanded={open}
    controls={controls}
    buttonRef={buttonRef}
    className="h-8 gap-0.5"
  >
    <span className={`text-[13px] ${atRoot ? 'text-neutral-900' : ''}`}>{section}</span>
    <Icon
      type="caret-down"
      size="xs"
      className={`shrink-0 transition-transform duration-(--dur-quick) ease-(--ease-standard) ${open ? 'rotate-180' : ''}`}
    />
  </TextLink>
);

/** The panel's path field. */
const PathLine: React.FC<PathLineProps> = ({
  section,
  onSectionClick,
  switcher,
  crumbs = [],
  name,
  id,
  back,
  label = 'Address',
  fading = false,
}) => {
  const atRoot = name === undefined;
  const { keep, listRef, currentRef } = usePathFold(crumbs.length, name);
  const [open, setOpen] = useState(false);
  const trigger = useRef<React.ComponentRef<'button'>>(null);
  const switcherId = useId();
  const isOpen = open && switcher !== undefined;

  return (
    // Row one keeps 40px; the field is laid over it, so growing open covers what is below
    // instead of pushing it down. `z-30` sits over row two and the scroller's sticky bands.
    <div className="relative h-10 min-w-0 flex-1">
      <div
        onKeyDown={(event) => {
          if (isOpen && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
        }}
        // Closing, the outline and shadow hold until the list has folded away, then fade.
        className={`absolute inset-x-0 top-0 z-30 rounded-md transition-[box-shadow,background-color] duration-(--dur-instant) ease-(--ease-standard) ${
          isOpen
            ? 'bg-white shadow-(--shadow-overlay) ring-1 ring-neutral-300'
            : 'bg-neutral-50 delay-(--dur-quick)'
        }`}
      >
        <div className="relative flex h-10 min-w-0 items-center">
          {/* Back's column is held even when Back is omitted, so the path never shifts, and
              the switcher's up-a-level glyphs line up under it. */}
          {back ? (
            <IconButton
              label={`Back to ${back.label}`}
              variant="bare"
              onClick={back.onBack}
              // Flush on the field's left edge: the field is the button's box, so its
              // ring sits inside it, and its wash takes the field's left corners.
              className="h-10 w-8 shrink-0 rounded-l-md rounded-r-none text-neutral-700 transition-colors duration-(--dur-instant) ease-(--ease-standard) hover:bg-neutral-100 hover:text-neutral-900 focus:-outline-offset-2!"
            >
              <Icon type="arrow-left" size="sm" />
            </IconButton>
          ) : (
            <span aria-hidden="true" className="w-8 shrink-0" />
          )}
          <div
            className={`ml-1 flex h-full min-w-0 flex-1 items-center transition-opacity duration-(--dur-quick) ease-(--ease-standard) ${fading ? 'opacity-0' : 'opacity-100'} ${atRoot || !id ? 'mr-2' : ''}`}
          >
            <nav aria-label={label} className="min-w-0 flex-1">
              <ol
                ref={listRef}
                className="flex min-w-0 items-center gap-1.5 overflow-hidden text-[13px] leading-5 whitespace-nowrap text-neutral-600"
              >
                <li
                  className="flex shrink-0 items-center"
                  // The trigger is a control, so the root's "current page" sits on its item.
                  aria-current={switcher && atRoot ? 'page' : undefined}
                >
                  {switcher ? (
                    <SwitcherTrigger
                      section={section}
                      atRoot={atRoot}
                      open={isOpen}
                      controls={switcherId}
                      onToggle={() => setOpen((was) => !was)}
                      buttonRef={trigger}
                    />
                  ) : !atRoot && onSectionClick ? (
                    <TextLink tone="neutral" weight="regular" size="sm" onClick={onSectionClick}>
                      <span className="text-[13px]">{section}</span>
                    </TextLink>
                  ) : (
                    <span
                      className={atRoot ? 'font-semibold text-neutral-900' : undefined}
                      aria-current={atRoot ? 'page' : undefined}
                    >
                      {section}
                    </span>
                  )}
                </li>
                {visibleCrumbs(crumbs, keep).map((crumb) =>
                  'hidden' in crumb ? (
                    <HiddenLevels key="…" crumbs={crumb.hidden} />
                  ) : (
                    <li
                      key={crumb.key}
                      className="flex min-w-[3em] shrink-[3] items-center gap-1.5"
                    >
                      <Separator />
                      <TextLink
                        tone="neutral"
                        weight="regular"
                        size="sm"
                        onClick={crumb.onSelect}
                        className="max-w-32 min-w-0"
                      >
                        <span className="truncate text-[13px]">{crumb.label}</span>
                      </TextLink>
                    </li>
                  ),
                )}
                {!atRoot && (
                  <li className="flex min-w-0 flex-1 items-center gap-1.5">
                    <Separator />
                    <span
                      ref={currentRef}
                      aria-current="page"
                      title={name}
                      className="truncate font-semibold text-neutral-900"
                    >
                      {name}
                    </span>
                  </li>
                )}
              </ol>
            </nav>
            {!atRoot && id && <IdCopy id={id} />}
          </div>
        </div>
        {switcher && (
          <SectionSwitcher
            id={switcherId}
            open={isOpen}
            rows={switcher.rows}
            onGoToRoot={switcher.onGoToRoot}
            onResume={switcher.onResume}
            onClose={() => setOpen(false)}
            triggerRef={trigger}
          />
        )}
      </div>
    </div>
  );
};

export default PathLine;
