/**
 * @module docsite/internals/DocLink
 * @description An anchor for the Internals pages: in-page, to another docs page, or out to GitHub.
 * @see docs/docs-site.md
 */
import React from 'react';
import { managerUrl, navigateDocs, useReveal } from './navigation';

export interface DocLinkProps {
  /** `#anchor`, `?path=/docs/…`, or an absolute URL. */
  href: string;
  children: React.ReactNode;
  className?: string;
  title?: string;
}

const plainClick = (e: React.MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** A link that lands where the Internals pages expect it to. */
const DocLink: React.FC<DocLinkProps> = ({ href, children, className = '', title }) => {
  const reveal = useReveal();
  if (/^https?:/.test(href)) {
    return (
      <a href={href} className={className} title={title} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  if (href.startsWith('#')) {
    return (
      <a
        href={href}
        className={className}
        title={title}
        onClick={(e) => {
          if (!reveal || !plainClick(e)) return;
          e.preventDefault();
          reveal(href.slice(1));
        }}
      >
        {children}
      </a>
    );
  }
  return (
    <a
      href={managerUrl(href)}
      target="_top"
      className={className}
      title={title}
      onClick={(e) => {
        if (plainClick(e) && navigateDocs(href)) e.preventDefault();
      }}
    >
      {children}
    </a>
  );
};

export default DocLink;
