/**
 * @module sidepanel/contexts/OktaIntentContext
 * @description Whether the reader is pointing at an action that opens an Okta tab. That
 * signal lifts the ring in the panel top's Okta context.
 *
 * @remarks
 * - An Okta action spreads the handlers from `useOktaIntent` on its control, or on a wrapper
 *   around it. Hover or focus marks it active. Leave, blur or unmount clears it.
 * - The panel top reads `usePointingAtOkta`. Each source is tracked by its own id, so two
 *   overlapping sources cannot clear each other.
 * - The writer and the reader sit on two contexts, so a source never re-renders when the
 *   flag flips. Without a provider (a story, a unit test, the guide), the handlers do nothing
 *   and the flag is `false`.
 *
 * @see docs/page-shell.md
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';

/** The stable write half, read by sources. */
interface OktaIntentWriter {
  set: (source: string, active: boolean) => void;
}

const OktaIntentValueContext = createContext(false);
const OktaIntentWriterContext = createContext<OktaIntentWriter | null>(null);

/** Props for {@link OktaIntentProvider}. */
export interface OktaIntentProviderProps {
  /** The tree whose Okta actions and mark share the signal. */
  children: ReactNode;
}

/** Holds the set of sources currently pointed at, and publishes whether it is empty. */
export const OktaIntentProvider: React.FC<OktaIntentProviderProps> = ({ children }) => {
  const [sources, setSources] = useState<ReadonlySet<string>>(() => new Set());
  const set = useCallback((source: string, active: boolean) => {
    setSources((prev) => {
      if (prev.has(source) === active) return prev;
      const next = new Set(prev);
      if (active) next.add(source);
      else next.delete(source);
      return next;
    });
  }, []);
  const writer = useMemo(() => ({ set }), [set]);
  return (
    <OktaIntentWriterContext.Provider value={writer}>
      <OktaIntentValueContext.Provider value={sources.size > 0}>
        {children}
      </OktaIntentValueContext.Provider>
    </OktaIntentWriterContext.Provider>
  );
};

/** The handlers {@link useOktaIntent} returns: spread them on the control or a wrapper. */
export interface OktaIntentHandlers {
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
}

/**
 * Report hover and focus on an action that opens an Okta tab. Pointer and focus
 * are tracked apart, so leaving with the pointer keeps a focused control active.
 *
 * @returns Handlers for the control (React's focus events bubble, so a wrapper
 * element works as well as the control itself).
 */
export function useOktaIntent(): OktaIntentHandlers {
  const writer = useContext(OktaIntentWriterContext);
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const active = hovered || focused;

  useEffect(() => {
    if (!writer) return;
    writer.set(id, active);
  }, [writer, id, active]);
  // Unmount (a menu closing under the pointer) clears this source.
  useEffect(() => () => writer?.set(id, false), [writer, id]);

  return useMemo(
    () => ({
      onPointerEnter: () => setHovered(true),
      onPointerLeave: () => setHovered(false),
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    }),
    [],
  );
}

/** True while any Okta action under the provider is hovered or focused. */
export function usePointingAtOkta(): boolean {
  return useContext(OktaIntentValueContext);
}
