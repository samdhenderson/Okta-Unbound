/**
 * @module docsite/internals/KindBadge
 * @description The kind and visibility marks beside an Internals name.
 * @see docs/docs-site.md
 */
import React from 'react';
import { Badge } from '../../sidepanel/components/shared';
import { KIND_LABEL } from './labels';
import type { EntryKind, Visibility } from './types';

const VISIBILITY_TITLE: Record<Exclude<Visibility, 'export'>, string> = {
  internal: 'Not part of the module’s exports: tagged @internal, or declared in the file only',
  private: 'A private or protected class member',
};

/** The visibility mark. Exports carry none. */
export const VisibilityBadge: React.FC<{ visibility: Visibility }> = ({ visibility }) =>
  visibility === 'export' ? null : (
    <Badge
      variant="neutral"
      title={VISIBILITY_TITLE[visibility]}
      className="border-dashed bg-white! text-neutral-600!"
    >
      {visibility}
    </Badge>
  );

/** The kind mark, preceded by the visibility mark when the entry is not an export. */
const KindBadge: React.FC<{ kind: EntryKind; visibility?: Visibility }> = ({
  kind,
  visibility = 'export',
}) => (
  <span className="inline-flex shrink-0 items-center gap-1.5">
    <VisibilityBadge visibility={visibility} />
    <Badge variant="neutral">{KIND_LABEL[kind]}</Badge>
  </span>
);

export default KindBadge;
