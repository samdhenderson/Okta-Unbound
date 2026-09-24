/**
 * @module sidepanel/components/home/GuideLinkRow
 * @description The last row on Home: the two ways out of the panel that are not
 * an Okta entity, the user guide and the feedback form.
 *
 * A quiet row, not a card. The guide opens in a new tab through the caller's
 * handler (the row knows nothing about `chrome.tabs`, so it renders in Storybook
 * unmocked); the feedback link is a plain anchor to a pre-titled GitHub issue,
 * styled to sit beside the `link` button as its equal.
 */
import React from 'react';
import { Button } from '../shared';
import Icon from '../shared/Icon';
import { newIssueUrl } from '../../../shared/githubLinks';

/** Props for {@link GuideLinkRow}. */
export interface GuideLinkRowProps {
  /** Open the user guide. `HomeTab` wires it to `openGuide('welcome')`. */
  onOpenGuide: () => void;
}

/** The pre-titled issue the feedback link lands on. */
const FEEDBACK_URL = newIssueUrl('Feedback: ');

/**
 * One line, two links: "User guide" and "Send feedback". The anchor borrows the
 * `link` button's typography and hover so the pair reads as one row of phrases,
 * with the external-link glyph marking the one that leaves the extension.
 */
const GuideLinkRow: React.FC<GuideLinkRowProps> = ({ onOpenGuide }) => (
  <nav aria-label="Help" className="flex items-center gap-6 px-(--sp-row-x)">
    <Button variant="link" size="sm" icon="book" onClick={onOpenGuide}>
      User guide
    </Button>
    {/* §3 exception: raw <a>. A navigation that leaves the extension is a link, not a
        button (the same call `ListRow` and `PaletteRow` make when given an `href`), and
        `Button` cannot render an anchor. The classes below mirror `Button`'s `link`
        variant at `size="sm"`; when `Button` grows an `href`, this moves onto it. */}
    <a
      href={FEEDBACK_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-9 items-center gap-2 rounded-sm py-1.5 text-xs font-medium text-primary-text underline-offset-2 transition-colors duration-(--dur-instant) hover:text-primary-dark hover:underline focus:outline-2 focus:outline-offset-2 focus:outline-primary"
      style={{ fontFamily: 'var(--font-heading)' }}
    >
      Send feedback
      <Icon type="external-link" size="sm" />
    </a>
  </nav>
);

export default GuideLinkRow;
