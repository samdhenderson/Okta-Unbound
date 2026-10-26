/**
 * @module sidepanel/components/panelTop/AddressBar
 * @description The panel's address: where the *panel* is — section, trail, entity, id.
 *
 * A 48px neutral field — the panel top's band height, shared with the mark and
 * Refresh. The path line reads `Section › [crumbs ›] Entity`; the
 * section label and every crumb go back up to their level, which is what
 * replaces a back button. Below it, the entity's id copies on click and confirms
 * in place for as long as `useCopyToClipboard` holds its flag. Trailing slots take
 * the gathered offer chip and the session segment, split by a hairline.
 *
 * It describes what you are browsing and never the live Okta tab — that is the
 * mark's job, and the offer's. Plain data in; the caller resolves the view stack.
 */
import React from 'react';
import { TextLink } from '../shared';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';

/**
 * Crumbs past this many collapse to the first, an ellipsis and the last, so the
 * entity name keeps the room it needs in a 360px panel.
 */
const MAX_VISIBLE_CRUMBS = 2;

/** One intermediate level between the section and the entity. */
export interface AddressCrumb {
  /** Stable React key. */
  key: string;
  /** Visible label. */
  label: string;
  /** Go back to this level. */
  onSelect: () => void;
}

/** Props for {@link AddressBar}. */
export interface AddressBarProps {
  /** The section's label — `Groups`, `Users`. Always shown. */
  section: string;
  /**
   * Go back to the section's root. Wired only while an entity is open; at the
   * root the label is the current page and is not a control.
   */
  onSectionClick?: () => void;
  /** Levels between the section and the entity, root-first. */
  crumbs?: AddressCrumb[];
  /** The open entity's display name. Omit at a section root. */
  name?: string;
  /** The open entity's id, shown on the second line and copied on click. */
  id?: string;
  /** The gathered handoff chip, when there is one. */
  chip?: React.ReactNode;
  /**
   * The path's landmark name. `Address` in the panel, which draws one; a page
   * drawing several (the guide's frames) names each, since axe requires
   * landmarks of one role to be told apart.
   */
  label?: string;
  /** The session segment, after the divider. */
  session: React.ReactNode;
  /**
   * Fade the path and id out — the first half of a navigation crossfade. The
   * field, the chip and the session segment stay put.
   */
  fading?: boolean;
}

/** The `›` between path segments — decoration, so hidden from assistive tech. */
const Separator: React.FC = () => (
  <span aria-hidden="true" className="shrink-0 text-neutral-400">
    ›
  </span>
);

/** The id line: the id and a copy glyph, swapping to a confirmation after a copy. */
const IdCopy: React.FC<{ id: string }> = ({ id }) => {
  const { copied, copy } = useCopyToClipboard();
  return (
    <TextLink
      tone="muted"
      size="sm"
      weight="regular"
      onClick={() => copy(id)}
      title="Copy id"
      className="max-w-full gap-1.25 self-start"
    >
      {copied ? (
        <span className="font-mono text-[10.5px] leading-3.5 text-success-text">
          <span aria-hidden="true">✓ </span>Copied
        </span>
      ) : (
        <>
          <span className="sr-only">Copy id</span>{' '}
          <span className="truncate font-mono text-[10.5px] leading-3.5">{id}</span>
          <span aria-hidden="true" className="text-[11px] leading-none">
            ⧉
          </span>
        </>
      )}
    </TextLink>
  );
};

/** First crumb, a counted ellipsis, last crumb — or every crumb when there are few. */
function visibleCrumbs(crumbs: AddressCrumb[]): (AddressCrumb | { hidden: AddressCrumb[] })[] {
  if (crumbs.length <= MAX_VISIBLE_CRUMBS) return crumbs;
  return [crumbs[0], { hidden: crumbs.slice(1, -1) }, crumbs[crumbs.length - 1]];
}

/** The panel's address field — see the module description. */
const AddressBar: React.FC<AddressBarProps> = ({
  section,
  onSectionClick,
  crumbs = [],
  name,
  id,
  chip,
  label = 'Address',
  session,
  fading = false,
}) => {
  const atRoot = name === undefined;

  return (
    <div className="flex min-h-12 items-center gap-2 rounded-md border border-neutral-200 bg-neutral-50 py-0.75 pr-1 pl-3">
      <div
        className={`flex min-w-0 flex-1 flex-col justify-center transition-opacity duration-(--dur-quick) ease-(--ease-standard) ${fading ? 'opacity-0' : 'opacity-100'}`}
      >
        <nav aria-label={label} className="min-w-0">
          <ol className="flex min-w-0 items-center gap-1.5 overflow-hidden text-sm whitespace-nowrap">
            <li className="flex shrink-0 items-center">
              {!atRoot && onSectionClick ? (
                <TextLink tone="neutral" weight="regular" onClick={onSectionClick}>
                  {section}
                </TextLink>
              ) : (
                <span className="text-neutral-600" aria-current={atRoot ? 'page' : undefined}>
                  {section}
                </span>
              )}
            </li>
            {visibleCrumbs(crumbs).map((crumb) =>
              'hidden' in crumb ? (
                <li key="…" className="flex shrink-0 items-center gap-1.5">
                  <Separator />
                  <span
                    className="text-neutral-600"
                    title={crumb.hidden.map((c) => c.label).join(' › ')}
                  >
                    <span aria-hidden="true">…</span>
                    <span className="sr-only">
                      {crumb.hidden.length === 1
                        ? '1 more level'
                        : `${crumb.hidden.length} more levels`}
                    </span>
                  </span>
                </li>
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
                <span
                  aria-current="page"
                  className="truncate text-[15px] font-semibold tracking-[-0.01em] text-neutral-900"
                >
                  {name}
                </span>
              </li>
            )}
          </ol>
        </nav>
        {!atRoot && id && <IdCopy id={id} />}
      </div>
      {chip}
      <span aria-hidden="true" className="mx-0.5 my-2 w-px self-stretch bg-neutral-200" />
      {session}
    </div>
  );
};

export default AddressBar;
