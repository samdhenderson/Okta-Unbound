/**
 * @module sidepanel/components/home/GuideInvite
 * @description The first-run invitation on Home: what Home is, and the way to the user guide.
 * It sits above Spine, Home's container of tasks.
 *
 * @remarks
 * - It stays until the reader answers it, by opening the guide or dismissing it. Closing the
 *   panel is not an answer.
 *
 * @see docs/guide.md
 */
import React from 'react';
import Button from '../shared/Button';

/** Props for {@link GuideInvite}. */
export interface GuideInviteProps {
  /** Open the guide's welcome chapter. */
  onOpenGuide: () => void;
  /** Decline. */
  onDismiss: () => void;
}

/** Render the invitation. */
const GuideInvite: React.FC<GuideInviteProps> = ({ onOpenGuide, onDismiss }) => (
  <section
    aria-label="User guide invitation"
    className="space-y-2 rounded-md bg-primary-light p-(--sp-card)"
  >
    <p className="text-sm text-primary-text">
      Home lists what the panel can do in your Okta org, by kind. The user guide walks through every
      section.
    </p>
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={onOpenGuide}>
        Open the user guide
      </Button>
      <Button size="sm" variant="ghost" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  </section>
);

export default GuideInvite;
