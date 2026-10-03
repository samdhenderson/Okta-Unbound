/**
 * @module sidepanel/components/panelTop/HandoffFold
 * @description The Okta-tab offer, folded down over the address field.
 *
 * Covers the field exactly (the parent is `relative` and carries the 600px
 * perspective) and swings down from its top edge, so nothing below it moves.
 * Holding it — pointer or focus — pauses the countdown, and the lead line says
 * so. Closed, it is `inert`: folded away, it cannot take focus or a click.
 *
 * Presentational: {@link sidepanel/components/panelTop/useHandoffOffer.useHandoffOffer}
 * owns the phase and the countdown.
 */
import React, { useRef } from 'react';
import { Button } from '../shared';

interface HandoffFoldProps {
  /** Whether the fold is down. */
  open: boolean;
  /** The Okta tab's entity name. */
  name: string;
  /** The countdown is held; swaps the lead line to say so. */
  paused: boolean;
  /** Open the offered entity in the panel. */
  onShowHere: () => void;
  /** Reports whether the fold is held by pointer or focus — either one pauses. */
  onHoverChange: (held: boolean) => void;
}

/** The offer overlay — see the module description. */
const HandoffFold: React.FC<HandoffFoldProps> = ({
  open,
  name,
  paused,
  onShowHere,
  onHoverChange,
}) => {
  // Pointer and focus each hold the fold; it is released only when both let go.
  const held = useRef({ pointer: false, focus: false });
  const report = (part: 'pointer' | 'focus', value: boolean) => {
    held.current[part] = value;
    onHoverChange(held.current.pointer || held.current.focus);
  };

  const pose = open ? 'rotate-x-0 opacity-100' : '-rotate-x-90 opacity-0 pointer-events-none';

  return (
    <div
      role="group"
      aria-label="Okta tab offer"
      aria-hidden={!open}
      inert={!open}
      onMouseEnter={() => report('pointer', true)}
      onMouseLeave={() => report('pointer', false)}
      onFocus={() => report('focus', true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) report('focus', false);
      }}
      className={`absolute inset-0 flex origin-top items-center gap-2 rounded-md border border-[color-mix(in_oklch,var(--color-primary)_35%,transparent)] bg-primary-light pr-1 pl-3 [transition:transform_var(--dur-travel)_var(--ease-standard),opacity_var(--dur-move)_var(--ease-standard)] ${pose}`}
    >
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden whitespace-nowrap">
        <span className="text-[11px] leading-3.5 text-primary-text">
          {paused ? 'Paused · Okta tab is on' : 'Okta tab moved to'}
        </span>
        <span className="truncate text-sm leading-4.5 font-semibold text-neutral-900">{name}</span>
      </div>
      <Button variant="primary" size="sm" onClick={onShowHere} className="shrink-0">
        Show here
      </Button>
    </div>
  );
};

export default HandoffFold;
