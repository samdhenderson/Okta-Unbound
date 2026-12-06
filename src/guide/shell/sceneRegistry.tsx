/**
 * @module guide/shell/sceneRegistry
 * @description The scenes on the page, in order, and which one the reader is on. The dock lists
 * them under the current chapter and follows the scroll.
 *
 * @remarks
 * - `Scene` and `Band` register themselves on mount (id, title, element). The provider keeps
 *   one `IntersectionObserver` over every registered element, and the scene across the reading
 *   line is the active one (`readingScene`). Above the first scene nothing is active, which is
 *   the show at the top.
 * - At the page's end the last scene is the active one, however short it is.
 * - Nothing here is a correctness decision: it only decides which row in the dock is lit.
 *
 * @see docs/guide.md
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/** The element id the dock links to, from a scene or band title. */
export function sceneId(title: string): string {
  return `feature-${slug(title)}`;
}

/** The id of that section's heading, for `aria-labelledby`. */
export function sceneHeadingId(title: string): string {
  return `scene-${slug(title)}`;
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export interface SceneEntry {
  /** The element id the dock links to (`#<id>` scrolls there). */
  id: string;
  /** The scene's heading. */
  title: string;
}

interface SceneRegistry {
  /** Registered scenes in document order. */
  scenes: ReadonlyArray<SceneEntry>;
  /** The scene the reader is on, or `null` at the show. */
  active: string | null;
  /** Called by a scene on mount; returns the unregister. */
  register: (entry: SceneEntry, element: HTMLElement) => () => void;
}

const noop = () => {};

const SceneRegistryContext = createContext<SceneRegistry>({
  scenes: [],
  active: null,
  register: () => noop,
});

/** Sort registered elements into document order. */
function inDocumentOrder(entries: Map<string, { entry: SceneEntry; element: HTMLElement }>) {
  return [...entries.values()]
    .sort((a, b) =>
      a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )
    .map((item) => item.entry);
}

/** Where the reading line sits, as a fraction of the viewport's height. */
const READING_LINE = 0.35;

/** Slack for a fractional scroll position at the page's end, in pixels. */
const END_SLACK = 2;

/** Whether a page that scrolls is at the end of its scroll. */
export function pageAtEnd(scrollY: number, viewport: number, pageHeight: number): boolean {
  return pageHeight > viewport && scrollY + viewport >= pageHeight - END_SLACK;
}

/**
 * The scene being read: the last one whose top has reached the reading line, so
 * the scene before a gap stays lit through it. Above the first (the show) none
 * is. At the page's end it is the last scene, which may be too short to ever
 * reach the line.
 *
 * @param scenes - Every scene in document order, with its top in the viewport.
 */
export function readingScene(
  scenes: ReadonlyArray<{ id: string; top: number }>,
  line: number,
  atEnd: boolean,
): string | null {
  if (atEnd && scenes.length > 0) return scenes[scenes.length - 1].id;
  let reading: string | null = null;
  for (const scene of scenes) if (scene.top <= line) reading = scene.id;
  return reading;
}

export const SceneRegistryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const items = useRef(new Map<string, { entry: SceneEntry; element: HTMLElement }>());
  const [scenes, setScenes] = useState<ReadonlyArray<SceneEntry>>([]);
  const [active, setActive] = useState<string | null>(null);
  const observer = useRef<IntersectionObserver | null>(null);

  // One observer for every scene, watching a reading line a third of the way
  // down the screen: a crossing is when to ask again, and `readingScene` is the
  // answer. The page's end is asked on scroll, because a last scene too short to
  // reach the line never crosses it.
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return;
    let frame = 0;
    let wasAtEnd = false;
    const decide = () => {
      const tops = [...items.current.values()]
        .sort((a, b) =>
          a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
        )
        .map(({ entry, element }) => ({ id: entry.id, top: element.getBoundingClientRect().top }));
      setActive(readingScene(tops, window.innerHeight * READING_LINE, wasAtEnd));
    };
    const readEnd = () => {
      frame = 0;
      const atEnd = pageAtEnd(
        window.scrollY,
        window.innerHeight,
        document.documentElement.scrollHeight,
      );
      if (atEnd === wasAtEnd) return;
      wasAtEnd = atEnd;
      decide();
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(readEnd);
    };
    const io = new IntersectionObserver(decide, {
      rootMargin: `-${READING_LINE * 100}% 0px -${(1 - READING_LINE) * 100 - 1}% 0px`,
    });
    observer.current = io;
    items.current.forEach(({ element }) => io.observe(element));
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      io.disconnect();
      observer.current = null;
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const register = useCallback((entry: SceneEntry, element: HTMLElement) => {
    items.current.set(entry.id, { entry, element });
    observer.current?.observe(element);
    setScenes(inDocumentOrder(items.current));
    return () => {
      items.current.delete(entry.id);
      observer.current?.unobserve(element);
      setScenes(inDocumentOrder(items.current));
    };
  }, []);

  const value = useMemo(() => ({ scenes, active, register }), [scenes, active, register]);
  return <SceneRegistryContext.Provider value={value}>{children}</SceneRegistryContext.Provider>;
};

/** The registry, for the dock. */
export function useSceneRegistry(): SceneRegistry {
  return useContext(SceneRegistryContext);
}

/** Register the element as a scene for as long as it is mounted. */
export function useRegisterScene(entry: SceneEntry, element: HTMLElement | null): void {
  const { register } = useContext(SceneRegistryContext);
  const { id, title } = entry;
  useEffect(() => {
    if (!element) return;
    return register({ id, title }, element);
  }, [register, id, title, element]);
}
