/**
 * @module guide/shell/sceneRegistry
 * @description The scenes on the page, in order, and which one the reader is on. The dock lists
 * them under the current chapter and follows the scroll.
 *
 * @remarks
 * - `Scene` and `Band` register themselves on mount (id, title, element). The provider keeps
 *   one `IntersectionObserver` over every registered element, and the section covering the
 *   most of the viewport is the active one.
 * - Below a fifth of the viewport nothing is active, which is the show at the top.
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

export const SceneRegistryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const items = useRef(new Map<string, { entry: SceneEntry; element: HTMLElement }>());
  const [scenes, setScenes] = useState<ReadonlyArray<SceneEntry>>([]);
  const [active, setActive] = useState<string | null>(null);
  const crossing = useRef(new Set<string>());
  const observer = useRef<IntersectionObserver | null>(null);

  // One observer for every scene, watching a reading line a third of the way
  // down the screen. The scene across it is the one being read, however tall
  // it is: a pinned scene runs to several screens, so how much of it is visible
  // says nothing. Between two scenes the last one stays lit; above the first
  // (the show) nothing is.
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = (entry.target as HTMLElement).id;
          if (entry.isIntersecting) crossing.current.add(id);
          else crossing.current.delete(id);
        });
        const order = [...items.current.values()].sort((a, b) =>
          a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
        );
        const lit = order.find(({ entry }) => crossing.current.has(entry.id));
        if (lit) {
          setActive(lit.entry.id);
          return;
        }
        const first = order[0]?.element;
        const line = window.innerHeight * READING_LINE;
        if (!first || first.getBoundingClientRect().top > line) setActive(null);
      },
      {
        rootMargin: `-${READING_LINE * 100}% 0px -${(1 - READING_LINE) * 100 - 1}% 0px`,
      },
    );
    observer.current = io;
    items.current.forEach(({ element }) => io.observe(element));
    return () => {
      io.disconnect();
      observer.current = null;
    };
  }, []);

  const register = useCallback((entry: SceneEntry, element: HTMLElement) => {
    items.current.set(entry.id, { entry, element });
    observer.current?.observe(element);
    setScenes(inDocumentOrder(items.current));
    return () => {
      items.current.delete(entry.id);
      crossing.current.delete(entry.id);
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
