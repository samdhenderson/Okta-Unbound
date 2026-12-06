/**
 * @module docsite/internals/Prose
 * @description Markdown from a doc comment, set in the Internals pages' type and with their links.
 * @see docs/docs-site.md
 */
import React from 'react';
import { CodeOrSourceMdx, Markdown } from '@storybook/addon-docs/blocks';
import DocLink from './DocLink';

export interface ProseProps {
  /** Markdown with every link already resolved by the generator. */
  children?: string;
  /** One line inside a table cell or a row: no paragraph box. */
  inline?: boolean;
  /** Type size: `sm` 13px for tables and rows, `md` 14px for entry bodies, `lg` 16px for a lead. */
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE = {
  sm: 'text-[13px] leading-5',
  md: 'text-sm leading-6',
  lg: 'text-base leading-6',
};

const BLOCK =
  '[&_p]:m-0 [&_p+p]:mt-2.5 [&_p+ul]:mt-2 [&_ul+p]:mt-2.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mb-1 [&_li]:pl-1 [&_li::marker]:text-neutral-400 [&_strong]:font-semibold [&_strong]:text-neutral-900 [&_.docblock-source]:my-3';

const InlineCode: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <code className="rounded-sm border border-neutral-100 bg-neutral-50 px-[3px] font-mono text-[0.86em] text-neutral-900 [overflow-wrap:anywhere]">
    {children}
  </code>
);

/** A fenced block: Storybook's highlighted Source block, TypeScript unless the fence says otherwise. */
const Fence: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const code = React.isValidElement<{ className?: string; children?: React.ReactNode }>(children)
    ? children.props
    : { children };
  return <CodeOrSourceMdx className={code.className ?? 'lang-ts'}>{code.children}</CodeOrSourceMdx>;
};

const Anchor: React.FC<{ href?: string; children?: React.ReactNode }> = ({ href, children }) =>
  href ? (
    <DocLink
      href={href}
      className="text-primary-text underline decoration-primary-highlight underline-offset-2 hover:decoration-primary-text"
    >
      {children}
    </DocLink>
  ) : (
    <>{children}</>
  );

const OVERRIDES = { a: Anchor, code: InlineCode, pre: Fence };

/** Doc-comment markdown. Renders nothing for an empty string. */
const Prose: React.FC<ProseProps> = ({ children, inline = false, size = 'md', className = '' }) => {
  if (!children) return null;
  const options = inline
    ? { forceInline: true, forceBlock: false, overrides: OVERRIDES }
    : { overrides: OVERRIDES };
  const Box = inline ? 'span' : 'div';
  return (
    <Box className={`${SIZE[size]} text-neutral-700 ${inline ? '' : BLOCK} ${className}`.trim()}>
      <Markdown options={options}>{children}</Markdown>
    </Box>
  );
};

export default Prose;
