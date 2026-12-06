/**
 * @module sidepanel/components/rules/builder/sentence/StatusLine
 * @description The sentence editor's status line, at its foot. It says what the last
 * edit did, such as "Moved “title is VP” up.".
 *
 * @remarks
 * - A polite live region, so a screen reader announces each edit.
 * - A long line ends in an ellipsis, and its whole text is in the title.
 * - Empty until an edit lands. A refused edit is said under its row instead.
 *
 * @see docs/rule-builder.md
 */
import React from 'react';

/** Props for {@link StatusLine}. */
interface StatusLineProps {
  /** What the last edit did, or `null`. */
  text: string | null;
}

/** Renders the last edit's status sentence. */
const StatusLine: React.FC<StatusLineProps> = ({ text }) => (
  <p
    role="status"
    aria-live="polite"
    title={text ?? undefined}
    className="min-h-4 truncate text-xs text-neutral-600"
  >
    {text}
  </p>
);

export default StatusLine;
