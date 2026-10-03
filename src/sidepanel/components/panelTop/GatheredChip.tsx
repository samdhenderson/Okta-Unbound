/**
 * @module sidepanel/components/panelTop/GatheredChip
 * @description The offer after its countdown: a 24px pill at the end of the path.
 *
 * At rest only its leading mark shows. Pointer or focus widens it to
 * "**name** · Show here"; a click there opens the entity. On touch there is no
 * hover, so the first tap widens it and the second acts. Keyboard focus widens it
 * before Enter can land, so a keyboard press always acts. The full phrase is the
 * control's accessible name in every state.
 */
import React, { useRef, useState } from 'react';
import { TextLink } from '../shared';

interface GatheredChipProps {
  /** Whether the chip is present. Closed, it shrinks to nothing and is `inert`. */
  open: boolean;
  /** The Okta tab's entity name. */
  name: string;
  /** Open the offered entity in the panel. */
  onShowHere: () => void;
  /** A 16px mark drawn at the leading edge — the still ring, which stands for the Okta tab. */
  mark?: React.ReactNode;
}

/** The gathered offer — see the module description. */
const GatheredChip: React.FC<GatheredChipProps> = ({ open, name, onShowHere, mark }) => {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tapped, setTapped] = useState(false);
  // Set on a touch pointer-down that found the chip collapsed. Read at pointer-down
  // because the tap's own focus event widens the chip before its click arrives.
  const touchWhileCollapsed = useRef(false);

  const expanded = hovered || focused || tapped;

  const activate = () => {
    const firstTap = touchWhileCollapsed.current;
    touchWhileCollapsed.current = false;
    if (firstTap) {
      setTapped(true);
      return;
    }
    onShowHere();
  };

  const width = !open ? 'max-w-0' : expanded ? 'max-w-65' : 'max-w-6';
  const pose = open ? 'scale-100 opacity-100' : 'pointer-events-none scale-40 opacity-0';

  return (
    <div
      aria-hidden={!open}
      inert={!open}
      onPointerDown={(e) => {
        touchWhileCollapsed.current = e.pointerType === 'touch' && !expanded;
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setTapped(false);
      }}
      className={`flex shrink-0 items-center overflow-hidden rounded-full bg-primary-light transition-[max-width,opacity,scale] duration-(--dur-move) ease-(--ease-standard) has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary ${width} ${pose}`}
    >
      <TextLink
        tone="primary"
        size="sm"
        weight="semibold"
        onClick={activate}
        className="h-6 shrink-0 gap-1.5 pr-2.5 pl-1 whitespace-nowrap"
      >
        <span className="inline-flex size-4 shrink-0 items-center justify-center">{mark}</span>
        {/* Real spaces between the parts: flex drops them visually, the accessible name keeps them. */}
        <span>{name}</span> <span className="font-normal">· Show here</span>
      </TextLink>
    </div>
  );
};

export default GatheredChip;
