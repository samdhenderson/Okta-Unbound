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
 * A reference can carry a **destination inside** the entity — a group's pane —
 * as a {@link NavigationIntent}. A plain `{ type, id }` keeps meaning exactly
 * what it always has, so no existing link changes behaviour.
 *
 * A rule that does not exist yet has no id to link: a `{ type: 'rule', draft }`
 * intent opens the Rules tab's builder on a new rule seeded with what the asking
 * surface established ({@link RuleBuilderSeed}). The write happens there, behind
 * the builder's own confirm, never at the surface that asked.
 *
 * Nothing in this module logs the ids it carries.
 */
import React, { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { GroupDetailTab } from '../components/groups/detail/groupDetailTab';
import type { MemberFilter } from '../components/members/memberAnalytics';
import type { UserDetailPane } from '../components/users/userDetailPane';
import type { RuleBuilderSeed } from '../components/rules/builder/ruleBuilderSeed';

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
 * Where inside a group to land. Omitted, a group link lands on the group's row in
 * the list, as it always has; with a `pane`, it opens the group's detail rung at
 * that pane. A `memberFilter` opens the Members pane already narrowed to one
 * attribute value — only that pane has a roster to filter, so the type allows it
 * nowhere else.
 */
export type GroupDestination =
  | { pane?: GroupDetailTab; memberFilter?: undefined }
  | { pane: 'members'; memberFilter: MemberFilter };

/**
 * What a user's rung is asked to check them against on arrival — *why is (or
 * isn't) this user in that group*, or *does this rule match them*. A group is
 * carried whole enough to assess (its type decides how membership can arise); a
 * rule is resolved from the org's rule inventory by id once that has loaded.
 */
export type QualificationTarget =
  { kind: 'group'; id: string; name: string; groupType: string } | { kind: 'rule'; id: string };

/**
 * Where inside a user to land. Omitted, a user link opens the user's detail
 * rung on its Groups pane, as it always has. One destination at a time: a pane,
 * a qualification check opened above the panes, or a comparison with a second
 * user already chosen.
 */
export type UserDestination =
  | { pane: UserDetailPane; check?: undefined; compareWith?: undefined }
  | { check: QualificationTarget; pane?: undefined; compareWith?: undefined }
  | {
      /** The id of the user to compare against, chosen by the reader upstream. */
      compareWith: string;
      pane?: undefined;
      check?: undefined;
    };

/**
 * A reference plus, for the kinds that have one, where inside the entity to land.
 * Every {@link EntityRef} is one, so existing callers pass what they always did.
 */
export type NavigationIntent =
  | EntityRef
  | ({ type: 'group'; id: string } & GroupDestination)
  | ({ type: 'user'; id: string } & UserDestination)
  | {
      type: 'rule';
      /** A new rule has no id yet. */
      id?: undefined;
      /** What the builder's new rule starts from. */
      draft: RuleBuilderSeed;
    };

/**
 * Per-type jump handlers. A type whose handler is omitted is reported as
 * unreachable rather than silently doing nothing — see the module note.
 *
 * A handler is called with the destination only when the intent carried one, so
 * a handler written for `(id)` sees exactly that for a plain link.
 */
export interface NavigationHandlers {
  rule?: (id: string) => void;
  /** Open the Rules tab's builder on a new rule seeded with `seed`. */
  ruleDraft?: (seed: RuleBuilderSeed) => void;
  group?: (id: string, destination?: GroupDestination) => void;
  user?: (id: string, destination?: UserDestination) => void;
  app?: (id: string) => void;
  policy?: (id: string) => void;
}

/** The context value returned by {@link useEntityNavigation}. */
export interface EntityNavigation {
  /**
   * Open the referenced entity on its own tab, at the destination the intent
   * names when it names one. A no-op for an unreachable type.
   */
  navigateTo: (intent: NavigationIntent) => void;
  /** Whether this build can currently navigate to that entity kind. */
  canNavigateTo: (type: EntityType) => boolean;
  /**
   * Whether this build can open the builder on a seeded new rule — a
   * `{ type: 'rule', draft }` intent. A surface offering "draft a rule" omits the
   * control when this is `false`.
   */
  canDraftRule: () => boolean;
}

/**
 * The value used when no provider is mounted: nothing is reachable and
 * `navigateTo` is inert. At module scope so consumers memoized on the context
 * value do not re-render when a provider-less tree re-renders.
 */
const NO_NAVIGATION: EntityNavigation = {
  navigateTo: () => {},
  canNavigateTo: () => false,
  canDraftRule: () => false,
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
      navigateTo: (intent) => {
        if (intent.type === 'rule' && 'draft' in intent) {
          handlers.ruleDraft?.(intent.draft);
          return;
        }
        if (intent.id === undefined) return;
        if (intent.type === 'group' && 'pane' in intent && intent.pane !== undefined) {
          const { type: _type, id, ...destination } = intent;
          handlers.group?.(id, destination);
          return;
        }
        if (
          intent.type === 'user' &&
          ('pane' in intent || 'check' in intent || 'compareWith' in intent)
        ) {
          const { type: _type, id, ...destination } = intent;
          handlers.user?.(id, destination);
          return;
        }
        handlers[intent.type]?.(intent.id);
      },
      canNavigateTo: (type) => typeof handlers[type] === 'function',
      canDraftRule: () => typeof handlers.ruleDraft === 'function',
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
