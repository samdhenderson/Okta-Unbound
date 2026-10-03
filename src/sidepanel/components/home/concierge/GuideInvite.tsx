/**
 * @module sidepanel/components/home/concierge/GuideInvite
 * @description The concierge's invitation to the user guide — the welcome a new
 * reader sees. It stays until they answer it: open the guide, or dismiss it.
 * Closing the panel is not an answer (`docs/guide.md`).
 */
import React from 'react';
import Button from '../../shared/Button';

/** Props for {@link GuideInvite}. */
export interface GuideInviteProps {
  /** Open the guide's welcome chapter. */
  onOpenGuide: () => void;
  /** Decline. */
  onDismiss: () => void;
}

/**
 * Render the invitation.
 *
 * @param props - See {@link GuideInviteProps}.
 */
const GuideInvite: React.FC<GuideInviteProps> = ({ onOpenGuide, onDismiss }) => (
  <div className="space-y-2 rounded-md bg-primary-light p-(--sp-card)">
    <p className="text-sm text-primary-text">
      New to Unbound for Okta? The user guide walks through every section of the panel.
    </p>
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={onOpenGuide}>
        Open the user guide
      </Button>
      <Button size="sm" variant="ghost" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  </div>
);

export default GuideInvite;
