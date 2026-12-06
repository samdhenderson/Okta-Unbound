/**
 * @module sidepanel/components/export/FilterRejection
 * @description Okta's own 400 for the Export filter, shown under the filter.
 *
 * @remarks
 * - `summary` is Okta's `errorSummary` and `causes` its `errorCauses`. Both are validated and
 *   bounded at the content-script boundary.
 * - They are untrusted text that an admin's own filter can echo. They render as React-escaped
 *   text only, never HTML, and nothing here logs them.
 *
 * @see docs/security.md
 */
import React from 'react';
import { AlertMessage } from '../shared';

/** Props for {@link FilterRejection}. */
export interface FilterRejectionProps {
  /** Okta's `errorSummary` and `errorCauses[].errorSummary`. */
  rejection: { summary: string; causes: readonly string[] };
}

/** Okta's 400 under the filter: its summary, then each cause it named. */
const FilterRejection: React.FC<FilterRejectionProps> = ({ rejection }) => (
  <div className="flex flex-col gap-1.5" data-testid="export-filter-rejection">
    <AlertMessage
      message={{
        type: 'danger',
        text: rejection.summary
          ? `Okta rejected this filter: ${rejection.summary}`
          : 'Okta rejected this filter and gave no reason.',
      }}
    />
    {rejection.causes.length > 0 && (
      <ul className="pl-4 list-disc text-sm text-danger-text">
        {rejection.causes.map((cause, index) => (
          <li key={index}>{cause}</li>
        ))}
      </ul>
    )}
  </div>
);

export default FilterRejection;
