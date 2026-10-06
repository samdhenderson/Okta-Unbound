/**
 * @module sidepanel/components/rules/builder/sentence/StatusLine
 * @description The sentence editor's status line: one line at its foot saying
 * what the last edit did ("Moved “title is VP” up."), announced politely to a
 * screen reader. A long line ends in an ellipsis, its whole text in the title.
 * Empty until an edit lands; a refused edit is said under its row instead.
 */
import React from 'react';

/** Props for {@link StatusLine}. */
interface StatusLineProps {
  /** What the last edit did, or `null`. */
  text: string | null;
}

/**
 * The status line.
 *
 * @param props - See {@link StatusLineProps}.
 */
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
