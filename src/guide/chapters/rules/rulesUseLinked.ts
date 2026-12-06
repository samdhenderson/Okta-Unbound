/**
 * @module guide/chapters/rules/rulesUseLinked
 * @description The hook behind the linked-hover surface: one hot marker number per scene.
 * @see docs/guide.md
 */
import { useCallback, useState } from 'react';

/**
 * One hot number per scene, shared by the frame side and the legend side.
 * Pointer enter and leave on either side set it; keyboard focus inside a frame
 * counts too, so a reader tabbing through a row sees its line light.
 */
export function useLinked() {
  const [hot, setHot] = useState<number | null>(null);
  return useCallback(
    (n: number) => ({
      'data-hot': hot === n ? 'true' : 'false',
      onPointerEnter: () => setHot(n),
      onPointerLeave: () => setHot((current) => (current === n ? null : current)),
      onFocusCapture: () => setHot(n),
      onBlurCapture: () => setHot((current) => (current === n ? null : current)),
    }),
    [hot],
  );
}

export type Bind = ReturnType<typeof useLinked>;
