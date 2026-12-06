/**
 * @module docsite/internals/CodeTokens
 * @description Signature and type text, coloured by token, with every resolvable name linked.
 * @see docs/docs-site.md
 */
import React from 'react';
import DocLink from './DocLink';
import type { CodeToken } from './types';

const INK: Record<string, string> = {
  k: 'text-neutral-500',
  t: 'text-neutral-900',
  s: 'text-success-text',
  n: 'text-warning-text',
  p: 'text-neutral-500',
  c: 'text-neutral-500 italic',
};

const LINK =
  'text-primary-text underline decoration-primary-highlight underline-offset-2 hover:decoration-primary-text';

/** The tokens as inline spans, for a table cell or a signature block. */
export const Tokens: React.FC<{ tokens?: CodeToken[] }> = ({ tokens }) => (
  <>
    {(tokens ?? []).map(([text, cls, href], i) =>
      href ? (
        <DocLink key={i} href={href} className={LINK}>
          {text}
        </DocLink>
      ) : cls ? (
        <span key={i} className={INK[cls]}>
          {text}
        </span>
      ) : (
        <React.Fragment key={i}>{text}</React.Fragment>
      ),
    )}
  </>
);

/** A type inside a table: monospace, wrapping anywhere. */
export const TypeText: React.FC<{ tokens?: CodeToken[] }> = ({ tokens }) =>
  tokens?.length ? (
    <code className="font-mono text-xs leading-5 text-neutral-700 [overflow-wrap:anywhere]">
      <Tokens tokens={tokens} />
    </code>
  ) : null;

/** A declaration's signature as a code block. */
const SignatureBlock: React.FC<{ tokens?: CodeToken[] }> = ({ tokens }) =>
  tokens?.length ? (
    <pre className="m-0 overflow-x-auto rounded-md border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 font-mono text-[13px] leading-5 text-neutral-700">
      <code>
        <Tokens tokens={tokens} />
      </code>
    </pre>
  ) : null;

export default SignatureBlock;
