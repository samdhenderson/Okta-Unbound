/**
 * @module sidepanel/contexts/NavigationContext
 * @description Cross-entity navigation ("take me to that rule, group, user or app"), published to
 * the whole tree so linking costs nothing at any depth.
 *
 * @remarks
 * - Absence is a first-class answer: {@link useEntityNavigation} never throws without a provider,
 *   and a provider may omit a handler for a type it cannot reach. Both surface through
 *   {@link EntityNavigation.canNavigateTo}, which lets `EntityLink` render plain text rather than
 *   a dead control. Some names have no navigable target at all, such as a rule's
 *   `isMemberOfGroupName("sales")`, which carries a name and no id.
 * - A reference can carry a destination inside the entity, such as a group's pane, as a
 *   {@link NavigationIntent}. A plain `{ type, id }` keeps its original meaning, so no existing
 *   link changes behaviour.
 * - A rule that does not exist yet has no id to link. A `{ type: 'rule', draft }` intent opens the
 *   Rules tab's builder on a new rule seeded with what the asking surface established
 *   ({@link RuleBuilderSeed}). The write happens there, behind the builder's own confirm, never at
 *   the surface that asked.
 * - Nothing in this module logs the ids it carries.
 */
import React, { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { GroupDetailTab } from '../components/groups/detail/groupDetailTab';
import type { MemberFilter } from '../components/members/memberAnalytics';
import type { UserDetailPane } from '../components/users/userDetailPane';
import type { RuleBuilderSeed } from '../components/rules/builder/ruleBuilderSeed';
import type { AppDetailTab } from '../components/apps/detail/appDetailTab';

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
 * Where inside a group to land. Every group link opens the group's detail rung:
 * omitted, on the rung's default pane; with a `pane`, at that pane. A `memberFilter` opens the
 * Members pane already narrowed to one attribute value: only that pane has a roster to filter,
 * so the type allows it nowhere else.
 */
export type GroupDestination =
  | { pane?: GroupDetailTab; memberFilter?: undefined; section?: undefined }
  | { pane: 'members'; memberFilter: MemberFilter; section?: undefined }
  | {
      pane: 'insights';
      /**
       * Open Insights at its MFA coverage section, with the roster loaded and
       * the scan's own confirm showing: the confirm states what the scan reads,
       * so a link never starts it.
       */
      section: 'mfa-coverage';
      memberFilter?: undefined;
    };

/**
 * What a user's rung is asked to check them against on arrival: *why is (or
 * isn't) this user in that group*, or *does this rule match them*. A group's
 * type decides how membership can arise: carried when the asker has read it, and
 * otherwise read by the user rung before it assesses anything. A rule is resolved
 * from the org's rule inventory by id once that has loaded.
 */
export type QualificationTarget =
  | {
      kind: 'group';
      id: string;
      name: string;
      /** Omitted when the asker never read it (a group picked by name): the rung reads it. */
      groupType?: string;
    }
  | { kind: 'rule'; id: string };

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
 * Where inside a rule to land. Omitted, the rule's page opens as it always has.
 * One verb at a time, each one the rule page's own: **Check user** already run
 * for a chosen user, **Edit groups** open (on a rule Okta will accept edits to),
 * or **Preview impact** started. None of them writes.
 */
export type RuleDestination = {
  open?:
    { verb: 'check-user'; userId: string } | { verb: 'edit-targets' } | { verb: 'preview-impact' };
};

/**
 * Where inside an app to land. Omitted, the app opens on Access. `scan` starts
 * the Profiles scan on arrival: the row that asks for it states its cost first.
 */
export type AppDestination =
  { pane?: AppDetailTab; scan?: undefined } | { pane: 'profiles'; scan: true };

/**
 * A reference plus, for the kinds that have one, where inside the entity to land.
 * Every {@link EntityRef} is one, so existing callers pass what they always did.
 */
export type NavigationIntent =
  | EntityRef
  | ({ type: 'group'; id: string } & GroupDestination)
  | ({ type: 'user'; id: string } & UserDestination)
  | ({ type: 'rule'; id: string } & RuleDestination)
  | ({ type: 'app'; id: string } & AppDestination)
  | {
      type: 'rule';
      /** A new rule has no id yet. */
      id?: undefined;
      /** What the builder's new rule starts from. */
      draft: RuleBuilderSeed;
    }
  | {
      type: 'user';
      /** A report is about no one person. */
      id?: undefined;
      /** Which report on the Users tab to open. */
      report: UsersReport;
    };

/**
 * An org-wide report on the Users tab: about people, but no one person. Opened at
 * its own guard (the read it states the cost of), never past it.
 */
export type UsersReport = 'sign-in-trouble';

/**
 * Per-type jump handlers. A type whose handler is omitted is reported as
 * unreachable rather than silently doing nothing; see the module remarks.
 *
 * A handler is called with the destination only when the intent carried one, so
 * a handler written for `(id)` sees exactly that for a plain link.
 */
export interface NavigationHandlers {
  rule?: (id: string, destination?: RuleDestination) => void;
  /** Open the Rules tab's builder on a new rule seeded with `seed`. */
  ruleDraft?: (seed: RuleBuilderSeed) => void;
  /** Open the Users tab at an org-wide report. */
  usersReport?: (report: UsersReport) => void;
  group?: (id: string, destination?: GroupDestination) => void;
  user?: (id: string, destination?: UserDestination) => void;
  app?: (id: string, destination?: AppDestination) => void;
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
   * Whether this build can open the builder on a seeded new rule: a
   * `{ type: 'rule', draft }` intent. A surface offering "draft a rule" omits the
   * control when this is `false`.
   */
  canDraftRule: () => boolean;
  /** Whether this build can open the Users tab at a report: a `{ type: 'user', report }` intent. */
  canOpenUsersReport: () => boolean;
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
  canOpenUsersReport: () => false,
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
        if (intent.type === 'user' && 'report' in intent) {
          handlers.usersReport?.(intent.report);
          return;
        }
        if (intent.id === undefined) return;
        if (intent.type === 'rule' && 'open' in intent && intent.open !== undefined) {
          handlers.rule?.(intent.id, { open: intent.open });
          return;
        }
        if (intent.type === 'app' && 'pane' in intent && intent.pane !== undefined) {
          const { type: _type, id, ...destination } = intent;
          handlers.app?.(id, destination);
          return;
        }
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
      canOpenUsersReport: () => typeof handlers.usersReport === 'function',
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
