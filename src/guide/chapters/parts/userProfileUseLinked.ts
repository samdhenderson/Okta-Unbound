/**
 * @module guide/chapters/parts/userProfileUseLinked
 * @description The hot-number hook behind the linked-hover surface of the user
 * profile scenes (`parts/userProfileLinked`).
 *
 * @see docs/guide.md
 */
import { useCallback, useState } from 'react';

/**
 * One hot number per scene, shared by the frame side and the legend side.
 * Pointer enter and leave on either side set it; keyboard focus inside a frame
 * counts too, so a reader tabbing through a form sees the same row light.
 */
export function useLinked() {
  const [hot, setHot] = useState<number | null>(null);
  const bind = useCallback(
    (n: number) => ({
      'data-hot': hot === n ? 'true' : 'false',
      onPointerEnter: () => setHot(n),
      onPointerLeave: () => setHot((current) => (current === n ? null : current)),
      onFocusCapture: () => setHot(n),
      onBlurCapture: () => setHot((current) => (current === n ? null : current)),
    }),
    [hot],
  );
  return bind;
}

export type Bind = ReturnType<typeof useLinked>;
