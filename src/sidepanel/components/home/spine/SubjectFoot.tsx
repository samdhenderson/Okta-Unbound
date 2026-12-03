/**
 * @module sidepanel/components/home/spine/SubjectFoot
 * @description What Spine's foot holds: the Okta tab's chip and the panel it
 * opens. Renders nothing when there is nothing to offer and no subject in use —
 * the foot itself is Spine's, so the rows never move either way.
 *
 * It owns only whether the panel is open; the subject and its verbs belong to
 * {@link module:sidepanel/hooks/useHomeSubject}. Each verb closes the panel and
 * returns focus to the chip.
 */
import React, { useId, useRef, useState } from 'react';
import SubjectChip, { type SubjectChipState } from './SubjectChip';
import SubjectPopover, { type SubjectPopoverState } from './SubjectPopover';
import type { HomeSubject } from '../../../hooks/useHomeSubject';

/** Props for {@link SubjectFoot}. */
export interface SubjectFootProps {
  /** Home's subject and the Okta tab's offer. */
  home: Pick<HomeSubject, 'subject' | 'offer' | 'moved' | 'offerIsFree' | 'facts' | 'use' | 'stop'>;
  /** The org's host, for the panel's kind line. */
  host: string | null;
  /** Open the subject's page. */
  onOpenPage: () => void;
  /** Where focus goes when a verb leaves no chip to return to (Stop using with no offer). */
  onChipGone: () => void;
}

/**
 * Render the chip, and its panel while open.
 *
 * @param props - See {@link SubjectFootProps}.
 */
const SubjectFoot: React.FC<SubjectFootProps> = ({ home, host, onOpenPage, onChipGone }) => {
  const [open, setOpen] = useState(false);
  const chipRef = useRef<HTMLButtonElement>(null);
  const panelId = `${useId()}-subject`;
  const { subject, offer, moved } = home;

  let chip: SubjectChipState;
  let panel: SubjectPopoverState;
  if (subject) {
    chip = { mode: 'used', subject, moved };
    panel = {
      mode: 'used',
      subject,
      memberCount: home.facts.memberCount,
      movedTo: moved ? offer : null,
      movedFree: home.offerIsFree,
    };
  } else if (offer) {
    chip = { mode: 'offer', entity: offer };
    panel = { mode: 'offer', entity: offer, free: home.offerIsFree };
  } else {
    return null;
  }

  // Each verb closes the panel and hands focus back to the chip once the
  // verb's render has landed — or, when the chip went with it, to the caller.
  const then = (verb: () => void) => () => {
    setOpen(false);
    verb();
    window.requestAnimationFrame(() => {
      if (chipRef.current?.isConnected) chipRef.current.focus();
      else onChipGone();
    });
  };

  return (
    <div className="absolute inset-x-0 top-0 h-14">
      <SubjectChip
        state={chip}
        expanded={open}
        // Only while open: a closed panel has no element for the id to name.
        controls={open ? panelId : undefined}
        onToggle={() => setOpen((now) => !now)}
        buttonRef={chipRef}
      />
      {open && (
        <SubjectPopover
          id={panelId}
          state={panel}
          host={host}
          returnFocusTo={chipRef}
          onClose={() => setOpen(false)}
          onUse={then(home.use)}
          onOpen={then(onOpenPage)}
          onStop={then(home.stop)}
        />
      )}
    </div>
  );
};

export default SubjectFoot;
