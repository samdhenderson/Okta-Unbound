/**
 * @module sidepanel/components/home/pinned/PinnedCard
 * @description Home's Pinned section: one compact row per pin, which opens it, with Unpin at the
 * row's end and Undo after an unpin.
 *
 * @remarks
 * - The section does not exist until something is pinned: an empty card would only explain a
 *   feature, and the Menu offers Pin on the page it is about. It stays while an Undo is on
 *   offer, so unpinning the last pin can still be taken back.
 * - Everything it does comes from {@link module:sidepanel/hooks/useHomePinned}. This component
 *   renders, and keeps keyboard focus in place when Unpin or Undo removes the button it was on.
 */
import React, { useEffect, useRef } from 'react';
import Button from '../../shared/Button';
import Eyebrow from '../../shared/Eyebrow';
import Icon from '../../shared/Icon';
import IconButton from '../../shared/IconButton';
import ListRow from '../../shared/ListRow';
import StretchedButton from '../../shared/StretchedButton';
import { KIND_ICON } from '../jumpDestinations';
import type { HomePinned } from '../../../hooks/useHomePinned';
import type { WorkingSetKind, WorkingSetRef } from '../../../../shared/storage/workingSetStore';

/** What each kind is called, singular. */
const KIND_NOUN: Readonly<Record<WorkingSetKind, string>> = {
  group: 'group',
  user: 'user',
  app: 'app',
  rule: 'rule',
};

const keyOf = (pin: Pick<WorkingSetRef, 'kind' | 'id'>) => `${pin.kind}:${pin.id}`;

/** Props for {@link PinnedCard}. */
export interface PinnedCardProps {
  /** The section's state. */
  pinned: HomePinned;
  /** Whether this build can open a kind in the panel. */
  canOpen: (kind: WorkingSetKind) => boolean;
  /** Open a pin in the panel. */
  onOpen: (pin: WorkingSetRef) => void;
}

/** Props for {@link PinRow}. */
interface PinRowProps {
  pin: WorkingSetRef;
  /** Open it; omitted when this build cannot open its kind. */
  onOpen?: () => void;
  onUnpin: () => void;
}

/** One pin: its kind, its name, and Unpin. The row opens it when it can. */
const PinRow: React.FC<PinRowProps> = ({ pin, onOpen, onUnpin }) => {
  return (
    <ListRow density="row" className="relative">
      {onOpen && <StretchedButton label={`Open ${pin.name}`} onClick={onOpen} />}
      <div className="flex min-w-0 items-start gap-2">
        <Icon type={KIND_ICON[pin.kind]} size="sm" className="mt-0.5 shrink-0 text-neutral-500" />
        <span className="min-w-0 flex-1 line-clamp-2 break-words text-sm font-semibold text-neutral-900">
          {pin.name}
        </span>
        <span className="shrink-0 pt-0.5 text-xs text-neutral-600">{KIND_NOUN[pin.kind]}</span>
        <IconButton
          label={`Unpin ${pin.name}`}
          variant="ghost"
          size="sm"
          className="relative z-10 shrink-0"
          onClick={onUnpin}
        >
          <Icon type="close" size="sm" />
        </IconButton>
      </div>
    </ListRow>
  );
};

/**
 * Render the section; nothing when there is no pin and no Undo on offer.
 *
 * @param props - See {@link PinnedCardProps}.
 */
const PinnedCard: React.FC<PinnedCardProps> = ({ pinned, canOpen, onOpen }) => {
  const { pins, unpin, total } = pinned;
  const sectionRef = useRef<HTMLElement>(null);
  const undoRef = useRef<HTMLDivElement>(null);
  const offeredFor = useRef<WorkingSetRef | null>(null);

  // After Unpin, focus goes to Undo — never left on the next pin's Unpin, where a
  // second press would release that one too. After Undo removes the button, focus
  // returns to the restored row; after the offer lapses, to the section.
  useEffect(() => {
    const released = unpin.released;
    const active = document.activeElement;
    const lost = active === document.body || active === null;
    const inside = lost || (active !== null && sectionRef.current?.contains(active) === true);
    const was = offeredFor.current;
    if (released && !was && inside) {
      undoRef.current?.querySelector<HTMLElement>('button')?.focus();
    } else if (!released && was && lost) {
      const row = sectionRef.current?.querySelector<HTMLElement>(
        `[data-pin-key="${keyOf(was)}"] button`,
      );
      (row ?? sectionRef.current)?.focus();
    }
    offeredFor.current = released;
  }, [unpin.released]);

  if (total === 0 && !unpin.released) return null;

  return (
    <section ref={sectionRef} tabIndex={-1} aria-label="Pinned" className="space-y-2">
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
        <ul aria-label="Pins" className="space-y-1">
          {pins.map((pin) => (
            <li key={keyOf(pin)} data-pin-key={keyOf(pin)}>
              <PinRow
                pin={pin}
                onOpen={canOpen(pin.kind) ? () => onOpen(pin) : undefined}
                onUnpin={() => unpin.unpin(pin)}
              />
            </li>
          ))}
        </ul>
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
