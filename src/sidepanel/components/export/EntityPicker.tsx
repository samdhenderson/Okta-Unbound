/**
 * @module sidepanel/components/export/EntityPicker
 * @description The Export tab's entity hub — every exportable entity, grouped by kind.
 *
 * Purely descriptor-driven: renders one compact {@link ListRow} button (icon +
 * name + description) per {@link module:sidepanel/export/types.EntityExport},
 * under a section heading. The section is decided by structure —
 * {@link module:sidepanel/export/registry.groupDescriptors} reads `context.kind`
 * and `source.kind`, never the name — so a renamed report cannot move. "From
 * your selection" leads, and appears only while the basket feeds a selection
 * export. Selecting a row hands its id back to the tab, which enters the
 * `configure` phase.
 */
import React from 'react';
import { EmptyState, Eyebrow, ListRow } from '../shared';
import Icon from '../shared/Icon';
import type { EntityExport } from '../../export/types';
import { groupDescriptors, type ExportHubSection } from '../../export/registry';

/** Props for {@link EntityPicker}. */
interface EntityPickerProps {
  /** Descriptors to offer, in display-name order (the output of `listDescriptors`). */
  descriptors: EntityExport[];
  /** Invoked with the chosen descriptor id when a row is clicked. */
  onSelect: (id: string) => void;
}

/** The heading each hub section is listed under. */
const SECTION_HEADING: Record<ExportHubSection, string> = {
  selection: 'From your selection',
  'whole-org': 'Whole org',
  'one-entity': 'Inside one group or app',
  report: 'Reports',
};

/**
 * Renders the grouped list of exportable entities. Shows an {@link EmptyState}
 * when no descriptors are registered.
 */
const EntityPicker: React.FC<EntityPickerProps> = ({ descriptors, onSelect }) => {
  if (descriptors.length === 0) {
    return (
      <EmptyState
        icon="download"
        title="No exports available"
        description="Connect to an Okta org to see the entities you can export."
      />
    );
  }

  return (
    <div className="flex flex-col gap-(--sp-rung)">
      {groupDescriptors(descriptors).map(({ section, descriptors: rows }) => {
        const headingId = `export-hub-${section}`;
        return (
          <section key={section} aria-labelledby={headingId} className="flex flex-col gap-2">
            {/* h2: one level below the Export tab's PageHeader <h1>. */}
            <Eyebrow as="h2" id={headingId}>
              {SECTION_HEADING[section]}
            </Eyebrow>
            <ul className="flex flex-col gap-2">
              {rows.map((descriptor) => {
                const descriptionId = `export-hub-desc-${descriptor.id}`;
                return (
                  <li key={descriptor.id}>
                    <ListRow
                      as="button"
                      density="compact"
                      onClick={() => onSelect(descriptor.id)}
                      ariaLabel={descriptor.displayName}
                      describedBy={descriptionId}
                      className="flex items-start gap-3"
                    >
                      <span
                        aria-hidden="true"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-primary-light text-primary-text shrink-0"
                      >
                        <Icon type={descriptor.icon} size="sm" />
                      </span>
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span className="text-sm font-semibold text-neutral-900">
                          {descriptor.displayName}
                        </span>
                        <span id={descriptionId} className="text-xs text-neutral-600">
                          {descriptor.description}
                        </span>
                      </span>
                      <span aria-hidden="true" className="self-center text-neutral-400">
                        <Icon type="chevron-right" size="sm" />
                      </span>
                    </ListRow>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
};

export default EntityPicker;
