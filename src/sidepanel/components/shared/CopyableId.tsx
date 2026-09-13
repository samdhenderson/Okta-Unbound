/**
 * @module sidepanel/components/shared/CopyableId
 * @description An Okta identifier shown inline, with a one-click copy — a
 * truncating `<code>` beside a ghost copy control.
 *
 * Distinct from {@link CopyButton}, a labelled `Button` for copying a body of text
 * (a list of emails, a CSV). This is for a single identifier in a line of metadata.
 */
import React from 'react';
import CopyIconButton from './CopyIconButton';

/** Props for {@link CopyableId}. */
export interface CopyableIdProps {
  /** The identifier to render and copy, e.g. an Okta group id. */
  value: string;
  /** Accessible name for the copy control, e.g. `"Copy group id"` — several of
      these can share a screen. */
  label: string;
  /** Extra classes merged onto the wrapper. */
  className?: string;
}

/**
 * Render an identifier with an inline copy control.
 *
 * @example
 * ```tsx
 * <CopyableId value={group.id} label="Copy group id" />
 * ```
 */
const CopyableId: React.FC<CopyableIdProps> = ({ value, label, className = '' }) => {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 ${className}`}>
      <code className="min-w-0 truncate font-mono text-xs text-neutral-500">{value}</code>
      <CopyIconButton value={value} label={label} />
    </span>
  );
};

export default CopyableId;
