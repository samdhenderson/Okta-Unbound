/**
 * @module sidepanel/contexts/NavigationContext
 * @description Cross-entity navigation — "take me to that rule / group / user /
 * app" — published to the whole tree so linking costs nothing at any depth.
 *
 * Absence is a first-class answer: {@link useEntityNavigation} never throws
 * without a provider, and a provider may omit a handler for a type it cannot
 * reach. Both surface through {@link EntityNavigation.canNavigateTo}, which lets
 * `EntityLink` render plain text rather than a dead control — some names have no
 * navigable target at all, such as a rule's `isMemberOfGroupName("sales")`, which
 * carries a name and no id.
 *
 * Nothing in this module logs the ids it carries.
 */
import React, { createContext, useContext, useMemo, type ReactNode } from 'react';

/** The entity kinds one surface can send a reader to another surface to see. */
export type EntityType = 'rule' | 'group' | 'user' | 'app' | 'policy';

/** A navigable reference: an entity kind plus its Okta id. */
export interface EntityRef {
  /** Which kind of entity, deciding both the destination tab and the glyph. */
  type: EntityType;
  /** The Okta id to open. */
  id: string;
}

/**
 * Per-type jump handlers. A type whose handler is omitted is reported as
 * unreachable rather than silently doing nothing — see the module note.
 */
export type NavigationHandlers = Partial<Record<EntityType, (id: string) => void>>;

/** The context value returned by {@link useEntityNavigation}. */
export interface EntityNavigation {
  /** Open the referenced entity on its own tab. A no-op for an unreachable type. */
  navigateTo: (ref: EntityRef) => void;
  /** Whether this build can currently navigate to that entity kind. */
  canNavigateTo: (type: EntityType) => boolean;
}

/**
 * The value used when no provider is mounted: nothing is reachable and
 * `navigateTo` is inert. At module scope so consumers memoized on the context
 * value do not re-render when a provider-less tree re-renders.
 */
const NO_NAVIGATION: EntityNavigation = {
  navigateTo: () => {},
  canNavigateTo: () => false,
};

const NavigationContext = createContext<EntityNavigation>(NO_NAVIGATION);

/** Props for {@link NavigationProvider}. */
export interface NavigationProviderProps {
  /**
   * The jump handlers this build can honour. Omit a type that has no destination
   * yet; `EntityLink` will render its name as plain text rather than as a dead
   * control.
   */
  handlers: NavigationHandlers;
  children: ReactNode;
}

/** Publishes the app's cross-entity jump handlers to the whole tree. */
export const NavigationProvider: React.FC<NavigationProviderProps> = ({ handlers, children }) => {
  const value = useMemo<EntityNavigation>(
    () => ({
      navigateTo: ({ type, id }) => handlers[type]?.(id),
      canNavigateTo: (type) => typeof handlers[type] === 'function',
    }),
    [handlers],
  );

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
};

/**
 * Access cross-entity navigation. Never throws: outside a
 * {@link NavigationProvider} every entity kind reports as unreachable, so a
 * component in a story or unit test needs no wrapper.
 */
export const useEntityNavigation = (): EntityNavigation => useContext(NavigationContext);
