/**
 * @module sidepanel/components/members/MemberFactList
 * @description A titled label/value `<dl>` inside a member row's disclosure: the Profile and
 * Lifecycle blocks.
 *
 * @remarks
 * - Presentational. It renders exactly the rows it is handed.
 * - Deciding which facts are worth a row (a non-empty profile value, a lifecycle date Okta
 *   returned) is the caller's job, so an empty list renders nothing rather than a title over
 *   no rows.
 */
import React from 'react';

/** One label/value row. */
export interface MemberFact {
  /** Stable React key. */
  key: string;
  /** The term, as the reader sees it. */
  label: string;
  /** The value, already formatted for display. */
  value: string;
  /** Render the value monospace, for raw attribute values and ids. */
  mono?: boolean;
}

/** Props for the fact list. */
interface MemberFactListProps {
  /** The block's heading, e.g. `Profile` or `Lifecycle`. */
  title: string;
  /** The rows, in display order. Empty ⇒ nothing renders. */
  facts: MemberFact[];
}

/** Renders a titled description list of a member's facts. */
const MemberFactList: React.FC<MemberFactListProps> = ({ title, facts }) => {
  if (facts.length === 0) return null;
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-neutral-600">{title}</div>
      <dl className="space-y-0.5">
        {facts.map((fact) => (
          <div key={fact.key} className="flex items-baseline justify-between gap-3">
            <dt className="shrink-0 text-xs text-neutral-600">{fact.label}</dt>
            <dd
              className={`min-w-0 truncate text-xs text-neutral-900 ${fact.mono ? 'font-mono' : ''}`}
            >
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

export default MemberFactList;
