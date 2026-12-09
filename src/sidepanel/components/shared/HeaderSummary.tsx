/**
 * @module sidepanel/components/shared/HeaderSummary
 * @description The page header's per-entity summary: a lead, its counts and an optional notice,
 * none of which is ever cut short. Drawn from an {@link EntitySummary}.
 *
 * @remarks
 * - The lead is a status dot and word, then the entity's defining traits. The counts are
 *   `value label` pairs, each kept whole, the row wrapping between them. The notice is one
 *   tone-coloured line. Every part wraps; nothing truncates.
 * - A container query sets the layout: in a narrow header the counts sit on their own line
 *   under the lead, and once the header is wide enough lead and counts flow as one line.
 * - Every item carries a leading middot in its own left padding, and the row is pulled left by
 *   that padding inside a clip. The first item on each line therefore loses its middot, so a
 *   wrapped line never starts or ends on a separator. The middots are decorative; each part
 *   reads as text in order, and the counts are a list.
 *
 * @see docs/page-shell.md
 */
import React from 'react';
import Icon from './Icon';
import type { BadgeVariant } from './Badge';
import { isSummaryEmpty, type EntitySummary, type SummaryNotice } from './identityDescriptor';

/** Props for {@link HeaderSummary}. */
export interface HeaderSummaryProps {
  summary: EntitySummary;
}

/** A mark's dot fill per {@link BadgeVariant}, the background `Badge` uses for the same variant. */
const DOT_BG: Record<BadgeVariant, string> = {
  primary: 'bg-primary',
  info: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  neutral: 'bg-neutral-400',
};

/** A notice's ink per tone. */
const NOTICE_TEXT: Record<SummaryNotice['tone'], string> = {
  neutral: 'text-neutral-600',
  info: 'text-primary-text',
  warning: 'text-warning-text',
  danger: 'text-danger-text',
};

/** Each item's leading middot, in its own left padding (`pl-4`). */
const ITEM = 'relative pl-4';

/** The middot. Clipped away on the first item of a line by the row's `-ml-4`. */
const Sep: React.FC = () => (
  <span aria-hidden="true" className="absolute top-0 left-0 w-4 text-center text-neutral-300">
    ·
  </span>
);

/** A comma for assistive tech between lead items, which the decorative middots do not give. */
const Pause: React.FC = () => <span className="sr-only">, </span>;

/** The header's summary of one entity. Renders nothing when it has nothing to say. */
const HeaderSummary: React.FC<HeaderSummaryProps> = ({ summary }) => {
  if (isSummaryEmpty(summary)) return null;
  const { lead, counts, notice } = summary;
  const hasLead = Boolean(lead.mark) || lead.traits.length > 0;

  return (
    <div className="@container text-[13px] leading-5">
      <div className="overflow-x-clip">
        <div className="-ml-4 flex flex-col gap-y-1 @[26rem]:flex-row @[26rem]:flex-wrap @[26rem]:gap-y-0.5">
          {hasLead && (
            <p className="flex flex-wrap text-neutral-600 @[26rem]:contents">
              {lead.mark && (
                <span
                  className={`${ITEM} font-medium ${
                    lead.mark.tone === 'danger' ? 'text-danger-text' : 'text-neutral-900'
                  }`}
                >
                  <Sep />
                  <span
                    aria-hidden="true"
                    className={`mr-1.5 inline-block h-2 w-2 rounded-full align-middle ${DOT_BG[lead.mark.tone]}`}
                  />
                  {lead.mark.text}
                  {lead.traits.length > 0 && <Pause />}
                </span>
              )}
              {lead.traits.map((trait, index) => (
                // Traits are a fixed, builder-authored sequence, so the index is stable.
                <span key={index} className={ITEM}>
                  <Sep />
                  {trait}
                  {index < lead.traits.length - 1 && <Pause />}
                </span>
              ))}
            </p>
          )}
          {counts.length > 0 && (
            // Explicit roles: `display: contents` can drop list semantics in some engines.
            <ul role="list" className="flex flex-wrap @[26rem]:contents">
              {counts.map((count, index) => (
                // Counts are a fixed, builder-authored sequence, so the index is stable.
                <li key={index} role="listitem" className={`${ITEM} break-words`}>
                  <Sep />
                  <span className="font-semibold text-neutral-900 tabular-nums">{count.value}</span>
                  {'\u00a0'}
                  <span className="text-neutral-600">{count.label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {notice && (
        <p className={`mt-1.5 flex items-start gap-1.5 ${NOTICE_TEXT[notice.tone]}`}>
          {(notice.tone === 'warning' || notice.tone === 'danger') && (
            <span aria-hidden="true" className="flex h-5 shrink-0 items-center">
              <Icon type="alert" size="xs" />
            </span>
          )}
          {(notice.tone === 'warning' || notice.tone === 'danger') && (
            <span className="sr-only">{notice.tone === 'danger' ? 'Problem: ' : 'Warning: '}</span>
          )}
          <span>{notice.text}</span>
        </p>
      )}
    </div>
  );
};

export default HeaderSummary;
