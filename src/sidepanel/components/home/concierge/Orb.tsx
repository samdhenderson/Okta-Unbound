/**
 * @module sidepanel/components/home/concierge/Orb
 * @description The concierge's mark: a dot in a frame. It breathes, with two
 * halo rings, only while the first-run greeting plays — the one decorative
 * loop ADR-0012 allows — and is still at every other time. Dimmed while no
 * Okta tab is connected. Decorative: hidden from assistive tech.
 */
import React from 'react';

/** Props for {@link Orb}. */
export interface OrbProps {
  /** Neutral rather than primary — nothing is connected. */
  dim?: boolean;
  /** Breathe, with halos: the first-run greeting only. */
  breathing?: boolean;
}

/**
 * Render the orb.
 *
 * @param props - See {@link OrbProps}.
 */
const Orb: React.FC<OrbProps> = ({ dim = false, breathing = false }) => (
  <span aria-hidden="true" className="relative inline-flex h-14 w-14 items-center justify-center">
    {breathing && (
      <>
        <span className="absolute inset-0 rounded-full bg-primary-light animate-orb-halo" />
        <span className="absolute inset-0 rounded-full bg-primary-light animate-orb-halo [animation-delay:calc(var(--dur-presence)/2)]" />
      </>
    )}
    <span
      className={`relative h-5 w-5 rounded-full ${dim ? 'bg-neutral-300' : 'bg-primary'} ${
        breathing ? 'animate-orb-breathe' : ''
      }`}
    />
  </span>
);

export default Orb;
