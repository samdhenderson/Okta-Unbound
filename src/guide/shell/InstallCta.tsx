/**
 * @module guide/shell/InstallCta
 * @description The hosted guide's one offer: a way to get the extension.
 *
 * @remarks
 * - The offer is an anchor, not a `Button`, because it leaves the page, and every outbound
 *   link in the product is an anchor (`shell/FeedbackLink`). The address and attributes
 *   come from `guide/links`, never from here.
 * - The component does not know which build it is in. Its two call sites (`shell/Dock`,
 *   `chapters/welcome`) decide that from `guide/host`, so a story can render it either way.
 *
 * @see docs/guide.md
 */
import React from 'react';
import Icon from '../../sidepanel/components/shared/Icon';
import { CHROME_WEB_STORE_URL, EXTERNAL_LINK_PROPS } from '../links';

export interface InstallCtaProps {
  /**
   * `rail` is the compact row at the dock's foot; `band` is the reading-size
   * offer inside a chapter's section.
   */
  variant?: 'rail' | 'band';
}

const LINK =
  'inline-flex items-center gap-1.5 rounded-sm font-medium text-primary-text underline-offset-2 transition-colors duration-(--dur-instant) ease-(--ease-standard) hover:text-primary-dark hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

const InstallCta: React.FC<InstallCtaProps> = ({ variant = 'rail' }) => {
  const link = (
    <a href={CHROME_WEB_STORE_URL} {...EXTERNAL_LINK_PROPS} className={LINK}>
      Install from the Chrome Web Store
      <Icon type="external-link" size="xs" />
    </a>
  );

  if (variant === 'rail') {
    return <p className="px-2 pb-3 text-[11px]">{link}</p>;
  }

  return (
    <p className="max-w-(--guide-prose-w) text-sm leading-relaxed text-neutral-700">
      Reading this on the web? Install Unbound for Okta, then open the panel beside your Okta tab.{' '}
      <span className="whitespace-nowrap">{link}</span>
    </p>
  );
};

export default InstallCta;
