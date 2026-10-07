/**
 * @module sidepanel/ask/answers
 * @description What each Ask verb answers with — evidence, never sentences.
 *
 * Every answer is data the copy is derived from, so a headline can be reworded
 * without moving what it is allowed to claim (`docs/claims.md`). Where a number
 * is only true once a walk finished, the union makes the number **unrepresentable**
 * on the unfinished branch: a {@link FindAnswer} that stopped early has `read`,
 * not `total`, so no renderer can print a total nothing counted.
 *
 * Every answer lists `established`: the entities it showed to be real and
 * relevant. Follow-up chips may prefill only from that list, the question's own
 * slots, or a value the reader tapped — never a guess (`then.ts`).
 */
import type { RankedAttribute } from '../components/members/memberAnalytics';
import type { AttrPredicate, EntityRef } from './slots';

/** Why an answer stopped short. A code; the sentence beside it is copy. */
export type PartialReason =
  /** The reader stopped the run before every page arrived. */
  | 'walk-stopped'
  /** A page of a walk failed, so the walk did not finish. */
  | 'walk-failed'
  /** The reader is not allowed to read something the answer needs (401/403). */
  | 'not-permitted';

/** A group rule, by identity. Not a slot kind — rules are shown, never asked about. */
export interface RuleRef {
  /** Okta rule id. */
  id: string;
  /** Rule name. */
  name: string;
}

/**
 * How a user holds an app, exactly as Okta reported it.
 *
 * `USER` is reported as returned: Okta reports a single scope per assignment and
 * prefers `USER` when both exist, so this never claims "assigned directly
 * only". `GROUP` names the granting group when one was resolved; `via: null`
 * means no single group was resolved, so none is claimed. `unreported` is an
 * assignment Okta listed without saying how it was made.
 */
export type Grant =
  { scope: 'USER' } | { scope: 'GROUP'; via: EntityRef | null } | { scope: 'unreported' };

/** Fields every answer carries. */
interface AnswerBase {
  /** Entities this answer showed to be real and relevant. Chips prefill only from these. */
  established: EntityRef[];
}

/** One user's reach to the app a Compare was narrowed to. */
export type AppReach = { reaches: true; grant: Grant } | { reaches: false };

/** Compare: what two users hold that the other does not. */
export type CompareAnswer = AnswerBase & {
  verb: 'compare';
  /** The first user. */
  a: EntityRef;
  /** The second user. */
  b: EntityRef;
  /** Groups each holds that the other does not, and how many they share. */
  groups: { onlyA: EntityRef[]; onlyB: EntityRef[]; shared: number };
} & (
    | {
        /** Both app walks finished: the app diff, and the narrowing app's reach when one was asked. */
        completeness: 'complete';
        apps: { onlyA: EntityRef[]; onlyB: EntityRef[]; shared: number };
        focus: { app: EntityRef; a: AppReach; b: AppReach } | null;
      }
    | {
        /** An app walk did not finish: no app claim at all, not a partial one. */
        completeness: { partial: PartialReason };
      }
  );

/** What one feeding rule says about the user. Each kind is a fact; none is a guess. */
export type RuleVerdict =
  /** The condition evaluates false. `clauses` are the failing clauses, reconstructed from the expression. */
  | { kind: 'fails'; clauses: string[] }
  /** The condition uses something this client does not evaluate (ADR-0001). Withheld, not guessed. */
  | { kind: 'unevaluable' }
  /** An ACTIVE rule's condition matches, yet the user is not in the group — the rule has not applied. */
  | { kind: 'matches' }
  /** The condition matches, but the rule is not ACTIVE, so it adds no one. */
  | { kind: 'inactive-would-match' }
  /** The rule excludes this user. */
  | { kind: 'excluded' };

/**
 * One way into the app that the user does not have: a group the app is
 * assigned to, and how that group gets its members.
 */
export type AccessPath = {
  /** A group the app is assigned to. */
  group: EntityRef;
} & (
  | {
      /** Fed by group rules: each one, with the user's verdict. Empty: no rule feeds it. */
      feed: 'rules';
      rules: Array<{ rule: RuleRef; verdict: RuleVerdict }>;
    }
  /** An app-sourced group: its members come from the source app, never from a rule. */
  | { feed: 'app-managed' }
  /** The org's rules could not be read, so how the group is fed is not stated. */
  | { feed: 'rules-unavailable' }
);

/** Why an Access answer is withheld. */
export type AccessWithheldReason =
  /** The user's assignment to the app could not be read, so neither yes nor no is known. */
  | 'assignment-unread'
  /**
   * Okta reports no assignment, yet the user is in a group the app is assigned
   * to. The two reads disagree, and neither is picked over the other.
   */
  | 'assignment-contradicts-groups'
  /** The app's group-assignment walk did not finish, so the paths are not all known. */
  | 'app-groups-incomplete';

/** Access: can this user reach this app, and if not, what stands in the way. */
export type AccessAnswer = AnswerBase & {
  verb: 'access';
  /** The user asked about. */
  user: EntityRef;
  /** The app asked about. */
  app: EntityRef;
} & (
    | {
        completeness: 'complete';
        /**
         * `grant` is the scope Okta reports for this user and app. `alsoVia` is
         * every granting group the user holds besides the one `grant` names —
         * a second way in — or `null` when the app's groups or the user's could
         * not be read.
         */
        outcome: { kind: 'yes'; grant: Grant; alsoVia: EntityRef[] | null };
      }
    | {
        completeness: 'complete';
        /**
         * Every granting group. Paths with a rule the user fails come first,
         * fewest failing clauses first; the copy states that ordering. `rulesChecked`
         * is a count of rules evaluated.
         */
        outcome: { kind: 'no'; paths: AccessPath[]; rulesChecked: number };
      }
    | {
        completeness: { partial: PartialReason };
        outcome: { kind: 'withheld'; reason: AccessWithheldReason };
      }
  );

/** Compose: a group's size and the attributes that carry a signal, each with its evidence. */
export type ComposeAnswer = AnswerBase & {
  verb: 'compose';
  /** The group asked about. */
  group: EntityRef;
} & (
    | {
        completeness: 'complete';
        /** Members walked — the whole roster, never a sample. */
        memberCount: number;
        /** Attributes with at least one signal, ranked. Empty is a real answer: nothing stands out. */
        signals: RankedAttribute[];
        /** Attributes with none, for the picker beneath. */
        quiet: RankedAttribute[];
        /**
         * Whether the group's feeding rules were read. `unavailable` means the
         * rule signal was not looked for, so a quiet attribute may still be one a
         * rule reads — the copy says so rather than calling it quiet outright.
         */
        ruleCoupling: 'checked' | 'unavailable';
      }
    | {
        /** The roster walk did not finish: no attribute claims at all. */
        completeness: { partial: PartialReason };
      }
  );

/** Find: the users matching a predicate. */
export type FindAnswer = AnswerBase & {
  verb: 'find';
  /** The predicate searched. */
  predicate: AttrPredicate;
  /** The first matches, for the list. */
  users: EntityRef[];
} & (
    | {
        completeness: 'complete';
        /** How many matched exactly — stated only because every page arrived. */
        total: number;
        /**
         * Users Okta's search returned whose value differs from the predicate's
         * only in case or spacing. Not matches: counted so the answer can name
         * them rather than fold them in or drop them unmentioned.
         */
        variants: number;
      }
    | {
        completeness: { partial: PartialReason };
        /** How many were read before the walk stopped. A floor the copy names as such, never a total. */
        read: number;
      }
  );

/** Why Build drafted no preview. A code; the sentence beside it is copy. */
export type BuildWithheldReason =
  /** The value holds both a single and a double quote, which no documented Okta string can carry. */
  | 'undraftable-value'
  /** The evaluator did not read the draft as matching every user the search found. */
  | 'evaluator-disagrees'
  /** The search for matching users did not finish. */
  | 'search-incomplete'
  /** The group's roster did not finish, so who would join is unknown. */
  | 'roster-incomplete';

/** Build: what a rule with this predicate would do to this group, before anything is written. */
export type BuildAnswer = AnswerBase & {
  verb: 'build';
  /** The predicate. */
  predicate: AttrPredicate;
  /** The target group. */
  group: EntityRef;
} & (
    | {
        completeness: 'complete';
        outcome: {
          kind: 'preview';
          /** The Okta expression the rule would carry, proven to parse back to the predicate. */
          expression: string;
          /** Users the rule would match: exact matches Okta's rules evaluate, so never a deactivated one. */
          matchCount: number;
          /** Of those, how many are not in the group yet. Adding a rule never removes anyone, so there is no "lose" count. */
          joinCount: number;
          /**
           * Rules already feeding this group on exactly this comparison, with no
           * exclusions — `null` when the org's rules could not be read, so none
           * is claimed either way.
           */
          overlaps: RuleRef[] | null;
        };
      }
    | {
        completeness: 'complete';
        outcome: { kind: 'withheld'; reason: 'undraftable-value' | 'evaluator-disagrees' };
      }
    | {
        completeness: { partial: PartialReason };
        outcome: { kind: 'withheld'; reason: 'search-incomplete' | 'roster-incomplete' };
      }
  );

/** Any Ask answer, keyed by `verb`. */
export type AskAnswer = CompareAnswer | AccessAnswer | ComposeAnswer | FindAnswer | BuildAnswer;
