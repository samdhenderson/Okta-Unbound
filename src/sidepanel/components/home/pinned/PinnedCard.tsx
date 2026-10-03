/**
 * @module sidepanel/components/home/pinned/PinnedCard
 * @description Home's Pinned section: the pins as a rail, the selected one
 * described below it, and Undo after an unpin.
 *
 * The section does not exist until something is pinned — an empty card would
 * only explain a feature, and the concierge and every detail header already
 * offer Pin. It stays while an Undo is on offer, so unpinning the last pin can
 * still be taken back. Everything it does comes from
 * {@link module:sidepanel/hooks/useHomePinned}; this component renders, and
 * keeps keyboard focus in place when Unpin or Undo removes the button it was on.
 */
import React, { useEffect, useRef } from 'react';
import Button from '../../shared/Button';
import Eyebrow from '../../shared/Eyebrow';
import type { AskPrefill } from '../../../ask/then';
import type { HomePinned } from '../../../hooks/useHomePinned';
import type { WorkingSetKind, WorkingSetRef } from '../../../../shared/storage/workingSetStore';
import PinDetailCard from './PinDetailCard';
import PinRail from './PinRail';

/** Props for {@link PinnedCard}. */
export interface PinnedCardProps {
  /** The card's state. */
  pinned: HomePinned;
  /** Ask a question a pin started. */
  onAsk: (ask: AskPrefill) => void;
  /** Whether this build can open a kind in the panel. */
  canOpen: (kind: WorkingSetKind) => boolean;
  /** Open a pin in the panel. */
  onOpen: (pin: WorkingSetRef) => void;
}

/**
 * Render the section; nothing when there is no pin and no Undo on offer.
 *
 * @param props - See {@link PinnedCardProps}.
 */
const PinnedCard: React.FC<PinnedCardProps> = ({ pinned, onAsk, canOpen, onOpen }) => {
  const { selected, unpin, total } = pinned;
  const sectionRef = useRef<HTMLElement>(null);
  const undoRef = useRef<HTMLDivElement>(null);
  const hadUndo = useRef(false);

  // After Unpin, focus goes to Undo — never left on the next pin's Unpin, where a
  // second press would release that one too. After Undo (or its lapse) removes
  // the button, focus returns to the selected pin on the rail.
  useEffect(() => {
    const offered = unpin.released !== null;
    const active = document.activeElement;
    const lost = active === document.body || active === null;
    const inside = lost || (active !== null && sectionRef.current?.contains(active) === true);
    if (offered && !hadUndo.current && inside) {
      undoRef.current?.querySelector<HTMLElement>('button')?.focus();
    } else if (!offered && hadUndo.current && lost) {
      const pressed = sectionRef.current?.querySelector<HTMLElement>(
        '[aria-label="Pins"] [aria-pressed="true"]',
      );
      (pressed ?? sectionRef.current)?.focus();
    }
    hadUndo.current = offered;
  }, [unpin.released]);

  if (total === 0 && !unpin.released) return null;

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label="Pinned"
      className="space-y-3 rounded-md border border-neutral-200 bg-white p-(--sp-card)"
    >
      <div className="flex items-baseline gap-2">
        <Eyebrow as="h3">Pinned</Eyebrow>
        {total > 0 && (
          <span className="text-xs tabular-nums text-neutral-600">
            <span aria-hidden="true">{total.toLocaleString()}</span>
            <span className="sr-only">
              {total === 1 ? '1 pin' : `${total.toLocaleString()} pins`}
            </span>
          </span>
        )}
      </div>

      {total > 0 && (
        <PinRail
          kinds={pinned.kinds}
          filter={pinned.filter}
          onFilter={pinned.setFilter}
          pins={pinned.shown}
          selected={selected}
          onSelect={pinned.select}
        />
      )}

      {selected && (
        <PinDetailCard
          pin={selected}
          detail={pinned.detail}
          readable={pinned.readable}
          asks={pinned.asks}
          onAsk={onAsk}
          onOpen={canOpen(selected.kind) ? () => onOpen(selected) : undefined}
          onUnpin={() => unpin.unpin(selected)}
        />
      )}

      {/* Mounted empty so the announcement lands when an unpin fills it. */}
      <div ref={undoRef} role="status" className="empty:hidden">
        {unpin.released && (
          <p className="flex flex-wrap items-center gap-2 rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-700">
            <span className="min-w-0 truncate">Unpinned {unpin.released.name}.</span>
            <Button variant="link" size="xs" onClick={unpin.undo}>
              Undo
            </Button>
          </p>
        )}
      </div>
    </section>
  );
};

export default PinnedCard;
