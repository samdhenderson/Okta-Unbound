/**
 * @module guide/chapters/export/hotLink
 * @description The Export chapter's marker-to-legend hover link: one link per scene, and the
 * legend row that lights with its marked element.
 * @see docs/guide.md
 */
import React, { useState } from 'react';
import type { LegendItem } from '../../shell/Callout';

/** One scene's hover link: which marker number is under the pointer, if any. */
export interface HotLink {
  hot: number | null;
  setHot: (n: number | null) => void;
}

/** One link per scene, so resting on marker 1 in one frame lights nothing in the next. */
export function useHotLink(): HotLink {
  const [hot, setHot] = useState<number | null>(null);
  return { hot, setHot };
}

/**
 * A legend row that lights while its marked element is under the pointer, and
 * lights the element back when the pointer rests on the sentence. The tint
 * sits on the sentence span with negative margins, so a lit row is the same
 * height as a resting one.
 */
export function hotRow(link: HotLink, n: number, text: React.ReactNode): LegendItem {
  const hot = link.hot === n;
  return {
    text: (
      <span
        data-hot={hot ? 'true' : undefined}
        className={`-mx-1.5 rounded px-1.5 py-0.5 box-decoration-clone transition-colors duration-(--dur-instant) ease-(--ease-standard) ${
          hot ? 'bg-primary-light' : ''
        }`}
        onPointerEnter={() => link.setHot(n)}
        onPointerLeave={() => link.setHot(null)}
      >
        {text}
      </span>
    ),
  };
}
