/**
 * @module docsite/SiteLink
 * @description A link to another docs page. A plain `<a href>` inside the preview iframe does not
 * move the manager, so a plain click goes to the manager over the channel, as addon-docs' links do.
 * @see docs/docs-site.md
 */
import React from 'react';
import { addons } from 'storybook/preview-api';
import { NAVIGATE_URL } from 'storybook/internal/core-events';
import { siteHref } from './siteMap';

type SiteLinkVariant = 'link' | 'bare';

/** Props for {@link SiteLink}. */
export interface SiteLinkProps {
  /** The page id from the site map, without the `--docs` suffix. */
  id: string;
  /** A heading id on that page. */
  anchor?: string;
  children: React.ReactNode;
  /** `link` is the primary-ink text link. `bare` inherits its ink, for a caller that styles it. */
  variant?: SiteLinkVariant;
  /** Layout classes, and the ink when the variant is `bare`. */
  className?: string;
  title?: string;
}

const variantClasses: Record<SiteLinkVariant, string> = {
  link: 'text-primary-text underline-offset-2 hover:text-primary-dark hover:underline',
  bare: '',
};

const baseClasses =
  'rounded-sm no-underline transition-colors duration-(--dur-instant) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

const SiteLink: React.FC<SiteLinkProps> = ({
  id,
  anchor,
  children,
  variant = 'link',
  className = '',
  title,
}) => {
  const href = siteHref(id, anchor);

  const onClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    try {
      addons.getChannel().emit(NAVIGATE_URL, href);
      event.preventDefault();
    } catch {
      // No channel (the preview ran outside Storybook): the browser follows the href.
    }
  };

  return (
    <a
      href={href}
      onClick={onClick}
      title={title}
      className={`${baseClasses} ${variantClasses[variant]} ${className}`}
    >
      {children}
    </a>
  );
};

export default SiteLink;
