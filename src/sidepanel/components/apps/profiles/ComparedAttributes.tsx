/**
 * @module sidepanel/components/apps/profiles/ComparedAttributes
 * @description *What gets compared*, behind a disclosure: the attributes a
 * group could hold, the mapped ones with their follows / differs split once a
 * scan has read it, and the ones left out with their reason as prose.
 *
 * Before a scan a mapped attribute's split is not known, so it is named as the
 * scan's to read — never guessed (`docs/claims.md`).
 */
import React from 'react';
import { DetailSection } from '../../shared';
import { pluralize } from '@/shared/utils/plural';
import type { ComparableAttributeSet } from '@/shared/appProfiles/appUserSchema';
import type { MappingSplit } from './assignmentProfiles';
import { exclusionText, mappingSplitText } from './profilesText';

/** Props for {@link ComparedAttributes}. */
export interface ComparedAttributesProps {
  /** The preflight's split. */
  attributes: ComparableAttributeSet;
  /** Per mapped attribute, the split a completed scan read. Omitted before one. */
  mappingSplit?: readonly MappingSplit[];
  /** Whether the disclosure starts open. */
  defaultOpen?: boolean;
}

/** One attribute line: its title, its key in mono when they differ, and a note. */
const AttributeLine: React.FC<{ title: string | null; name: string; note?: string }> = ({
  title,
  name,
  note,
}) => (
  <li className="min-w-0 px-(--sp-row-x) py-(--sp-row-y)">
    <span className="text-sm font-semibold text-neutral-900">{title ?? name}</span>
    {title && title !== name && (
      <span className="ml-(--sp-inline) font-mono text-xs text-neutral-500">{name}</span>
    )}
    {note && <p className="text-xs text-neutral-600">{note}</p>}
  </li>
);

/**
 * The compared and excluded attributes.
 *
 * @param props - See {@link ComparedAttributesProps}.
 */
const ComparedAttributes: React.FC<ComparedAttributesProps> = ({
  attributes,
  mappingSplit,
  defaultOpen = false,
}) => {
  const splits = new Map(mappingSplit?.map((split) => [split.attribute, split]));
  const { included, excluded } = attributes;

  return (
    <DetailSection
      title="What gets compared"
      collapsible
      defaultOpen={defaultOpen}
      summary={
        <p className="text-xs text-neutral-600">
          {pluralize(included.length, 'attribute')} compared
          {excluded.length > 0 ? `, ${excluded.length.toLocaleString()} left out` : ''}.
        </p>
      }
    >
      <div className="space-y-(--sp-rung)">
        {included.length > 0 && (
          <ul
            aria-label="Compared attributes"
            className="divide-y divide-neutral-100 rounded-md border border-neutral-200"
          >
            {included.map((attribute) => {
              const split = splits.get(attribute.name);
              let note: string | undefined;
              if (attribute.mapping) {
                note = split
                  ? mappingSplitText(split)
                  : 'Mapped from the Okta profile. The scan reads whether each value follows the mapping.';
              }
              return (
                <AttributeLine
                  key={attribute.name}
                  title={attribute.title}
                  name={attribute.name}
                  note={note}
                />
              );
            })}
          </ul>
        )}
        {excluded.length > 0 && (
          <div>
            <h3 className="mb-(--sp-field) text-xs font-semibold text-neutral-700">Left out</h3>
            <ul
              aria-label="Attributes left out"
              className="divide-y divide-neutral-100 rounded-md border border-neutral-200"
            >
              {excluded.map((attribute) => (
                <AttributeLine
                  key={attribute.name}
                  title={attribute.title}
                  name={attribute.name}
                  note={exclusionText(attribute.reason)}
                />
              ))}
            </ul>
          </div>
        )}
      </div>
    </DetailSection>
  );
};

export default ComparedAttributes;
