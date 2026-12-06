/**
 * @module guide/chapters/home/frames
 * @description The Home chapter's reader-scene frames: the tasks under an offered group, the search field with its answers, and the Pinned card.
 * @see docs/guide.md
 */
import React, { useState } from 'react';
import { Marker } from '../../shell/Callout';
import GuideSpine from '../parts/homeSpine';
import JumpBar from '../../../sidepanel/components/home/JumpBar';
import JumpResultRow from '../../../sidepanel/components/home/JumpResultRow';
import PinnedCard from '../../../sidepanel/components/home/pinned/PinnedCard';
import type { HomePinned } from '../../../sidepanel/hooks/useHomePinned';
import type { WorkingSetRef } from '../../../shared/storage/workingSetStore';
import { DEMO_ORIGIN } from '../../../sidepanel/demo/org';
import { PINS, engineering, idleJump, jumpHits, noop } from './fixtures';
import { HotTarget } from './hot';

/** Spine on the demo org, the Okta tab on Engineering - All, offered by the chip. */
export const TasksFrame: React.FC = () => (
  <Marker n={1} align="top">
    <HotTarget n={1}>
      <GuideSpine offer={{ kind: 'group', id: engineering.id, name: engineering.name }} />
    </HotTarget>
  </Marker>
);

/** The search field, typed into locally, and what it answers for "eng". */
export const SearchFrame: React.FC = () => {
  const [query, setQuery] = useState('');
  return (
    <div className="flex flex-col gap-2">
      <Marker n={1}>
        <HotTarget n={1}>
          <JumpBar
            jump={idleJump(query, setQuery)}
            onSelect={noop}
            canReach={() => true}
            oktaOrigin={DEMO_ORIGIN}
          />
        </HotTarget>
      </Marker>
      <Marker n={2} align="top">
        <HotTarget n={2}>
          <ul className="space-y-1">
            {jumpHits.map((result) => (
              <li key={result.id}>
                <JumpResultRow result={result} onSelect={noop} oktaOrigin={DEMO_ORIGIN} />
              </li>
            ))}
          </ul>
        </HotTarget>
      </Marker>
    </div>
  );
};

const keyOf = (pin: Pick<WorkingSetRef, 'kind' | 'id'>) => `${pin.kind}:${pin.id}`;

/**
 * Pinned, held in this frame's state the way `useHomePinned` holds it: the
 * pins, and an Unpin that offers Undo.
 */
function usePinnedFrame(): HomePinned {
  const [pins, setPins] = useState(PINS);
  const [released, setReleased] = useState<{ pin: WorkingSetRef; at: number } | null>(null);

  return {
    total: pins.length,
    pins,
    unpin: {
      released: released?.pin ?? null,
      unpin: (pin) => {
        const at = pins.findIndex((p) => keyOf(p) === keyOf(pin));
        setPins(pins.filter((p) => keyOf(p) !== keyOf(pin)));
        setReleased({ pin, at });
      },
      undo: () => {
        if (!released) return;
        setPins((all) => [...all.slice(0, released.at), released.pin, ...all.slice(released.at)]);
        setReleased(null);
      },
      dismiss: () => setReleased(null),
    },
  };
}

export const PinnedFrame: React.FC = () => {
  const pinned = usePinnedFrame();
  return (
    <Marker n={1} align="top">
      <HotTarget n={1}>
        <PinnedCard pinned={pinned} canOpen={() => true} onOpen={noop} />
      </HotTarget>
    </Marker>
  );
};
