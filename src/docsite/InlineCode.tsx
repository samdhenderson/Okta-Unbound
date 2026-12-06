/**
 * @module docsite/InlineCode
 * @description Text from the site map or the glossary with its backtick spans drawn as code and
 * its `**` spans as bold.
 * @see docs/docs-site.md
 */
import React from 'react';

/** Props for {@link InlineCode}. */
export interface InlineCodeProps {
  text: string;
}

/** The `**bold**` spans of a run of plain text. */
const withBold = (text: string, key: number): React.ReactNode =>
  text.split('**').map((part, index) =>
    index % 2 === 1 ? (
      <strong key={`${key}-${index}`} className="font-semibold text-neutral-900">
        {part}
      </strong>
    ) : (
      part
    ),
  );

const InlineCode: React.FC<InlineCodeProps> = ({ text }) => (
  <>
    {text.split('`').map((part, index) =>
      index % 2 === 1 ? (
        <code
          key={index}
          className="rounded-md border border-neutral-100 bg-neutral-50 px-1 font-mono text-[0.86em] text-neutral-900"
        >
          {part}
        </code>
      ) : (
        <React.Fragment key={index}>{withBold(part, index)}</React.Fragment>
      ),
    )}
  </>
);

export default InlineCode;
