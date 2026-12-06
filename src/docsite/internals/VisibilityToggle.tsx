/**
 * @module docsite/internals/VisibilityToggle
 * @description The module page's controls: show private and internal members, expand or collapse every entry.
 * @see docs/docs-site.md
 */
import React from 'react';
import { Button, Checkbox } from '../../sidepanel/components/shared';

export interface VisibilityToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** What the toggle would reveal on this page, e.g. "2 file-local declarations". Absent when nothing. */
  note?: string;
  /** Absent when no entry on the page has detail to expand. */
  onExpandAll?: () => void;
  onCollapseAll?: () => void;
}

/** One row: the visibility checkbox on the left, Expand all and Collapse all on the right. */
const VisibilityToggle: React.FC<VisibilityToggleProps> = ({
  checked,
  onChange,
  note,
  onExpandAll,
  onCollapseAll,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3.5">
    <Checkbox
      checked={checked}
      onChange={onChange}
      label={
        <span className="text-sm font-medium text-neutral-900">
          Show private and internal members
        </span>
      }
      description={
        <span className="text-xs text-neutral-600">{note ?? 'This module has none.'}</span>
      }
    />
    {onExpandAll && onCollapseAll && (
      <span className="flex items-center gap-1">
        <Button variant="ghost" size="xs" onClick={onExpandAll}>
          Expand all
        </Button>
        <Button variant="ghost" size="xs" onClick={onCollapseAll}>
          Collapse all
        </Button>
      </span>
    )}
  </div>
);

export default VisibilityToggle;
