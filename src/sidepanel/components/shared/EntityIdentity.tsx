/**
 * @module sidepanel/components/shared/EntityIdentity
 * @description Renders the fact rows of the header's expanded identity region.
 *
 * Takes the `rows` of an
 * {@link sidepanel/components/shared/identityDescriptor.EntityIdentityDescriptor}
 * and renders them to the secondary-text contract in `docs/design-system.md`: a
 * `metric`'s value is emphasised so the number reads before its unit, and an
 * `id` goes through the shared {@link CopyableId}. Facts in a row wrap together,
 * separated by a middot; an empty row is dropped rather than rendered blank.
 *
 * Rows only — the entity's name, badge and Okta link belong to the header's
 * title row, which is what keeps them on screen when the header is pinned and
 * this region is collapsed. A calmer-than-`danger` status is demoted here into a
 * dot plus a label rather than a trailing badge, so it cannot push the header to
 * a third line.
 */
import React from 'react';
import Icon, { type IconType } from '../shared/Icon';
import CopyableId from './CopyableId';
import type { BadgeVariant } from './Badge';
import type { IdentityFact, IdentityRow } from './identityDescriptor';

/** Props for {@link EntityIdentity}. */
export interface EntityIdentityProps {
  /** The descriptor's fact rows, in render order. Renders nothing when all are empty. */
  rows: IdentityRow[];
}

/**
 * A `status` fact's dot fill per {@link BadgeVariant}. Mirrors the background
 * token {@link sidepanel/components/shared/Badge.Badge} uses for the same variant.
 */
const STATUS_DOT_BG: Record<BadgeVariant, string> = {
  primary: 'bg-primary',
  info: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  neutral: 'bg-neutral-400',
};

/** A fact's leading glyph. Decorative — the fact's own text carries the meaning. */
const FactIcon: React.FC<{ type: IconType }> = ({ type }) => (
  <span aria-hidden="true" className="flex shrink-0 text-neutral-400">
    <Icon type={type} size="sm" />
  </span>
);

/** One fact: a count, a plain statement, a copyable id, or a demoted status. */
const Fact: React.FC<{ fact: IdentityFact }> = ({ fact }) => {
  if (fact.kind === 'id') {
    return <CopyableId value={fact.value} label={fact.copyLabel} />;
  }

  if (fact.kind === 'metric') {
    return (
      <span className="inline-flex items-center gap-1.5" title={fact.title}>
        <FactIcon type={fact.icon} />
        <span className="font-semibold text-neutral-900">{fact.value}</span>
        <span>{fact.label}</span>
      </span>
    );
  }

  if (fact.kind === 'status') {
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_BG[fact.variant]}`}
        />
        {/* Okta status names are long (`PASSWORD_EXPIRED`); without `min-w-0` the
            flex item refuses to shrink and overruns the title column at 360px. It
            truncates rather than wraps so the entity cannot drive header height;
            `title` keeps the full value reachable. */}
        <span className="truncate" title={fact.text}>
          {fact.text}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" title={fact.title}>
      {fact.icon && <FactIcon type={fact.icon} />}
      <span className="truncate">{fact.text}</span>
    </span>
  );
};

/** Render the identity region's fact rows. */
const EntityIdentity: React.FC<EntityIdentityProps> = ({ rows }) => {
  const populated = rows.filter((row) => row.length > 0);
  if (populated.length === 0) return null;

  return (
    <div className="flex flex-col gap-1">
      {populated.map((row, rowIndex) => (
        // Rows are a fixed, builder-authored sequence with no reordering, so the index is stable.
        <div
          key={rowIndex}
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600"
        >
          {row.map((fact, factIndex) => (
            // The separator shares a flex item with the fact that follows it: a
            // sibling separator wraps independently and orphans at the end of a line.
            <span key={factIndex} className="inline-flex min-w-0 items-center gap-x-2">
              {factIndex > 0 && (
                <span aria-hidden="true" className="text-neutral-300">
                  ·
                </span>
              )}
              <Fact fact={fact} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
};

export default EntityIdentity;
