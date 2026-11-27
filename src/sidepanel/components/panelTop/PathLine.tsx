/**
 * @module sidepanel/components/panelTop/PathLine
 * @description The panel top's second line: where the *panel* is, and the way back.
 *
 * One 32px neutral field reading `[Back] Section › [crumbs ›] Entity [id]`. Back
 * leads, named for where it goes (`Back to Engineering`), and is omitted — not
 * disabled — when there is nowhere to go back to. The section label and every
 * crumb go back up to their level within the section. Past two crumbs the middle
 * ones fold into a "⋯" that opens a shared `Menu` of the hidden levels, each going
 * back to its level. The entity's id trails the line and copies on click; in a
 * narrow panel it shows as its copy glyph alone, and keeps its accessible name.
 *
 * It describes what you are browsing and never the live Okta tab — that is the
 * chrome bar's Okta context. Plain data in; the caller resolves the view stack and
 * the panel's history.
 */
import React, { useId, useRef, useState } from 'react';
import { IconButton, Menu, MenuButton, TextLink } from '../shared';
import Icon from '../shared/Icon';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';

/**
 * Crumbs past this many collapse to the first, a menu of the hidden ones and the
 * last, so the entity name keeps the room it needs in a 360px panel.
 */
const MAX_VISIBLE_CRUMBS = 2;

/** One intermediate level between the section and the entity. */
export interface PathCrumb {
  /** Stable React key. */
  key: string;
  /** Visible label. */
  label: string;
  /** Go back to this level. */
  onSelect: () => void;
}

/** Back, as the path line draws it. */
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
  /** The open entity's id, trailing the line and copied on click. */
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

/** The `›` between path segments — decoration, so hidden from assistive tech. */
const Separator: React.FC = () => (
  <span aria-hidden="true" className="shrink-0 text-neutral-400">
    ›
  </span>
);

/** The id and a copy glyph, swapping to a confirmation after a copy. */
const IdCopy: React.FC<{ id: string }> = ({ id }) => {
  const { copied, copy } = useCopyToClipboard();
  return (
    <TextLink
      tone="muted"
      size="sm"
      weight="regular"
      onClick={() => copy(id)}
      title="Copy id"
      className="max-w-[40%] shrink-0 gap-1.25"
    >
      {copied ? (
        <span className="font-mono text-[10.5px] leading-3.5 text-success-text">
          <span aria-hidden="true">✓ </span>Copied
        </span>
      ) : (
        <>
          <span className="sr-only">Copy id</span>{' '}
          {/* A narrow panel shows the glyph alone; the id stays in the name. */}
          <span className="truncate font-mono text-[10.5px] leading-3.5 @max-[400px]:sr-only">
            {id}
          </span>
          <span aria-hidden="true" className="text-[11px] leading-none">
            ⧉
          </span>
        </>
      )}
    </TextLink>
  );
};

/** The "⋯" over the hidden middle crumbs, and the menu listing them. */
const HiddenLevels: React.FC<{ crumbs: PathCrumb[] }> = ({ crumbs }) => {
  const [open, setOpen] = useState(false);
  const trigger = useRef<React.ComponentRef<'button'>>(null);
  const menuId = useId();
  const label = crumbs.length === 1 ? '1 more level' : `${crumbs.length} more levels`;
  return (
    <li className="flex shrink-0 items-center gap-1">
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

/** First crumb, the hidden middle, last crumb — or every crumb when there are few. */
function visibleCrumbs(crumbs: PathCrumb[]): (PathCrumb | { hidden: PathCrumb[] })[] {
  if (crumbs.length <= MAX_VISIBLE_CRUMBS) return crumbs;
  return [crumbs[0], { hidden: crumbs.slice(1, -1) }, crumbs[crumbs.length - 1]];
}

/** The panel's path line — see the module description. */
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

  return (
    <div
      className={`@container relative flex h-8 items-center gap-1 rounded-md border border-neutral-200 bg-neutral-50 pr-1.5 ${back ? 'pl-0.5' : 'pl-3'}`}
    >
      {back && (
        <IconButton
          label={`Back to ${back.label}`}
          variant="subtle"
          size="sm"
          onClick={back.onBack}
          className="shrink-0"
        >
          <Icon type="chevron-left" size="sm" />
        </IconButton>
      )}
      <div
        className={`flex min-w-0 flex-1 items-center gap-2 transition-opacity duration-(--dur-quick) ease-(--ease-standard) ${fading ? 'opacity-0' : 'opacity-100'}`}
      >
        <nav aria-label={label} className="min-w-0 flex-1">
          <ol className="flex min-w-0 items-center gap-1.5 overflow-hidden text-sm whitespace-nowrap">
            <li className="flex shrink-0 items-center">
              {!atRoot && onSectionClick ? (
                <TextLink tone="neutral" weight="regular" onClick={onSectionClick}>
                  {section}
                </TextLink>
              ) : (
                <span
                  className={atRoot ? 'font-semibold text-neutral-900' : 'text-neutral-600'}
                  aria-current={atRoot ? 'page' : undefined}
                >
                  {section}
                </span>
              )}
            </li>
            {visibleCrumbs(crumbs).map((crumb) =>
              'hidden' in crumb ? (
                <HiddenLevels key="…" crumbs={crumb.hidden} />
              ) : (
                <li key={crumb.key} className="flex min-w-[3ch] shrink-[3] items-center gap-1.5">
                  <Separator />
                  <TextLink
                    tone="neutral"
                    weight="regular"
                    onClick={crumb.onSelect}
                    className="max-w-32"
                  >
                    <span className="truncate">{crumb.label}</span>
                  </TextLink>
                </li>
              ),
            )}
            {!atRoot && (
              <li className="flex min-w-0 items-center gap-1.5">
                <Separator />
                <span aria-current="page" className="truncate font-semibold text-neutral-900">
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
