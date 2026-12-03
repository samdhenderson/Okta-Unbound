/**
 * @module sidepanel/components/panelTop/PathLine
 * @description The path field on the panel top's first row: where the *panel*
 * is, and the way back.
 *
 * One 40px neutral field reading `[Back] Section › [crumbs ›] Entity [id]`. Back
 * sits flush on the field's left edge, a full arrow so it never reads as a crumb's
 * chevron, named for where it goes (`Back to Engineering`), and is omitted — not
 * disabled — when there is nowhere to go back to. The section label and every
 * crumb go back up to their level within the section; the entity takes whatever
 * width is left and is cut at its end.
 *
 * A deep path folds: past one intermediate level, the rest fold into an "N more
 * levels" control that opens a shared `Menu` of the hidden levels, each going
 * back to its level. When the entity's name is still cut with one level showing,
 * that level folds too ({@link module:sidepanel/components/panelTop/usePathFold}).
 * The entity's id trails the field as the word "ID" and a copy glyph, and copies the
 * whole id on click; the id itself is never shown cut short.
 *
 * It describes what you are browsing and never the live Okta tab — that is the
 * Okta context on the row beneath. Plain data in; the caller resolves the view
 * stack and the panel's history.
 */
import React, { useId, useRef, useState } from 'react';
import { IconButton, Menu, MenuButton, TextLink } from '../shared';
import Icon from '../shared/Icon';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';
import { usePathFold } from './usePathFold';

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
  /** Where Back goes — the place's name. The control is named `Back to <label>`. */
  label: string;
  /** Go there. */
  onBack: () => void;
}

/** Props for {@link PathLine}. */
export interface PathLineProps {
  /** The section's label — `Groups`, `Users`. Always shown. */
  section: string;
  /**
   * Go back to the section's root. Wired only while an entity is open; at the
   * root the label is the current page and is not a control.
   */
  onSectionClick?: () => void;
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
   * Fade the path and id out — the first half of a navigation crossfade. The
   * field and Back stay put.
   */
  fading?: boolean;
}

/** The chevron between path segments — decoration, so hidden from assistive tech. */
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

/** The panel's path field — see the module description. */
const PathLine: React.FC<PathLineProps> = ({
  section,
  onSectionClick,
  crumbs = [],
  name,
  id,
  back,
  label = 'Address',
  fading = false,
}) => {
  const atRoot = name === undefined;
  const { keep, listRef, currentRef } = usePathFold(crumbs.length, name);

  return (
    <div className="relative flex h-10 min-w-0 flex-1 items-center rounded-md bg-neutral-50">
      {back && (
        <IconButton
          label={`Back to ${back.label}`}
          variant="bare"
          onClick={back.onBack}
          // Flush on the field's left edge: the field is the button's box, so its
          // ring sits inside it, and its wash takes the field's left corners.
          className="h-10 w-9 shrink-0 rounded-l-md rounded-r-none text-neutral-700 transition-colors duration-(--dur-instant) ease-(--ease-standard) hover:bg-neutral-100 hover:text-neutral-900 focus:-outline-offset-2!"
        >
          <Icon type="arrow-left" size="sm" />
        </IconButton>
      )}
      <div
        className={`flex h-full min-w-0 flex-1 items-center transition-opacity duration-(--dur-quick) ease-(--ease-standard) ${back ? 'ml-1' : 'ml-3'} ${fading ? 'opacity-0' : 'opacity-100'} ${atRoot || !id ? 'mr-2' : ''}`}
      >
        <nav aria-label={label} className="min-w-0 flex-1">
          <ol
            ref={listRef}
            className="flex min-w-0 items-center gap-1.5 overflow-hidden text-[13px] leading-5 whitespace-nowrap text-neutral-600"
          >
            <li className="flex shrink-0 items-center">
              {!atRoot && onSectionClick ? (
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
                <li key={crumb.key} className="flex min-w-[3em] shrink-[3] items-center gap-1.5">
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
  );
};

export default PathLine;
