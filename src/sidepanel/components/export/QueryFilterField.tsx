/**
 * @module sidepanel/components/export/QueryFilterField
 * @description The Export filter for a list Okta narrows only by a starts-with `q`. It is one
 * field, and one sentence stating what it can and cannot narrow (from the descriptor's `reach`).
 *
 * @remarks
 * - `q` has no operators, no attribute choice, no `and`/`or` and no negation, so there is
 *   nothing to build. The field shows the parameter it sends.
 * - There is no Advanced disclosure because there is no expression language behind it.
 */
import React from 'react';
import { Input } from '../shared';
import FilterRejection from './FilterRejection';

/** Props for {@link QueryFilterField}. */
export interface QueryFilterFieldProps {
  /** The field label, e.g. "Name or label starts with". */
  label: string;
  /** The one sentence stating the reach of this export's filter. */
  reach: string;
  /** Example value. */
  placeholder: string;
  /** The typed value. */
  value: string;
  onChange: (value: string) => void;
  /** Okta's 400 for the value, or `null`. */
  rejection: { summary: string; causes: string[] } | null;
  disabled?: boolean;
}

/** The single starts-with field and its reach sentence. */
const QueryFilterField: React.FC<QueryFilterFieldProps> = ({
  label,
  reach,
  placeholder,
  value,
  onChange,
  rejection,
  disabled = false,
}) => (
  <div className="flex flex-col gap-1.5">
    <Input
      label={label}
      type="search"
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      hint={reach}
      disabled={disabled}
    />
    {value.trim() && (
      <p className="font-mono text-xs text-neutral-700" data-testid="export-filter-compiled">
        {`q=${value.trim()}`}
      </p>
    )}
    {rejection && <FilterRejection rejection={rejection} />}
  </div>
);

export default QueryFilterField;
