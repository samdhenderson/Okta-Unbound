/**
 * @module sidepanel/components/selection/run/PreflightSections
 * @description A confirm's structured findings: titled lists of named entities, each a
 * `ListRow` that shows the change it is part of.
 *
 * @remarks
 * - A verb declares its sections as data (`VerbPreflight.sections`), so this surface draws
 *   them without knowing which verb it is showing, such as a merge's target-group diff.
 * - A row the verb has no name for shows its id in mono, followed by "(no name loaded)".
 *   The id is not repeated as if it were a name.
 *
 * @see docs/selection-verbs.md
 */
import React from 'react';
import { Badge, Eyebrow, ListRow } from '../../shared';
import type { PreflightRow, PreflightSection } from '../../../selection/verbs/types';

/** Props for {@link PreflightSections}. */
export interface PreflightSectionsProps {
  /** The sections, in reading order. Empty renders nothing. */
  sections: readonly PreflightSection[];
}

/** The badge colour per tone: an addition reads as success, a removal as danger. */
const badgeVariant: Record<NonNullable<PreflightRow['tone']>, 'success' | 'danger'> = {
  added: 'success',
  removed: 'danger',
};

/** One entity line. `data-row-primary` is what a `removed` tone strikes through. */
const Row: React.FC<{ row: PreflightRow }> = ({ row }) => (
  <ListRow as="li" density="compact" tone={row.tone}>
    <span className="flex items-center justify-between gap-(--sp-inline)">
      {row.label ? (
        <span data-row-primary className="min-w-0 truncate text-sm text-neutral-900">
          {row.label}
        </span>
      ) : (
        <span data-row-primary className="min-w-0 truncate text-sm text-neutral-700">
          <span className="font-mono text-xs">{row.id}</span>
          <span className="text-xs text-neutral-600"> (no name loaded)</span>
        </span>
      )}
      {row.badge && (
        <Badge variant={row.tone ? badgeVariant[row.tone] : 'neutral'}>{row.badge}</Badge>
      )}
    </span>
  </ListRow>
);

/** Render a confirm's structured findings. Renders nothing for no sections. */
const PreflightSections: React.FC<PreflightSectionsProps> = ({ sections }) => {
  if (sections.length === 0) return null;
  return (
    <div className="space-y-(--sp-field)">
      {sections.map((section) => (
        <section key={section.id} aria-label={section.heading} className="space-y-(--sp-inline)">
          <Eyebrow as="h3">{section.heading}</Eyebrow>
          <ul className="space-y-(--sp-inline)">
            {section.rows.map((row) => (
              <Row key={row.id} row={row} />
            ))}
          </ul>
          {section.note && <p className="text-sm text-neutral-700">{section.note}</p>}
        </section>
      ))}
    </div>
  );
};

export default PreflightSections;
