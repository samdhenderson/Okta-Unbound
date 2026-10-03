/**
 * @module guide/chapters/home
 * @description The Home chapter: what can I ask about the page I am on.
 *
 * The show runs one question from greeting to answer, on the page of the demo
 * org's new hire, Priya Achterberg: the greeting names her page, its three
 * cards land, the Access card lands in Ask with her already in it and the
 * app blank open on its list, GitHub Enterprise is chosen from the recents and the
 * run is priced, and the answer says no and ends on the clause she fails in the
 * rule that fills GitHub - Engineering. Priya's department is mistyped in the
 * demo org (`demo/users.ts`), so the failing clause is what the demo's own rule
 * derives, not a caption.
 *
 * Four scenes, in the order a reader meets the tab: the concierge on a group
 * page, the search field under it, Ask (titled Sentence and Answer, because a
 * scene called Ask would be a second landmark named like the card), and the
 * pins (titled Pins, for the same reason). Every frame is a real leaf
 * component under the frame rule (`docs/guide.md`): nothing here, or anything
 * it imports, reaches the API, storage, or `chrome`. The hooks that drive Home
 * (`useConcierge`, `useHomeAsk`, `useHomePinned`) all read Okta, so the frames
 * are fed the values those hooks would hand over, built from the demo org by
 * the same pure functions: the cards and their costs (`fixtures/concierge`),
 * the Compose answer from the group's members and its feeding rule, the
 * Access answer from the app's assignments and the rules that fill them
 * (`ask/accessPaths`, the engine's own assessment), and every follow-up from
 * `thenChips`.
 *
 * Each scene ties its markers to its legend rows, one marker per row: rest on
 * a marked element and its sentence tints, rest on the sentence and the element
 * rings. Where one leaf owns everything a scene explains (the Ask card, the
 * Pinned card), the scene keeps one row, because a row with no element to ring breaks the tie.
 * The tie is local state in this file, so the shell's `Marker` and `Legend`
 * contracts stay as they are, and nothing in it moves: a ring and a tint on the
 * instant duration, and the dot keeps its place.
 *
 * Every frame carries the chrome the panel carries there and no more. The
 * greeting draws no box, the cards are `ListRow`s, Ask and Pinned draw their
 * own bordered cards. The one thing here the panel has not got is the
 * concierge's cards standing apart from its greeting: the greeting renders
 * them inside itself, and a marker needs a wrapper to point at, so the frame
 * passes the greeting no cards and lists the same `RecommendationCard`s under
 * it, at the gap the greeting puts between them.
 */
import React, { createContext, useContext, useMemo, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import { conciergeFor, demoCostFacts } from '../fixtures/concierge';
import ConciergeGreeting from '../../sidepanel/components/home/concierge/ConciergeGreeting';
import RecommendationCard from '../../sidepanel/components/home/concierge/RecommendationCard';
import { VERB_ICON } from '../../sidepanel/components/home/ask/verbIcons';
import AskCard from '../../sidepanel/components/home/ask/AskCard';
import JumpBar from '../../sidepanel/components/home/JumpBar';
import JumpResultRow from '../../sidepanel/components/home/JumpResultRow';
import PinnedCard from '../../sidepanel/components/home/pinned/PinnedCard';
import type { IconType } from '../../sidepanel/components/shared/Icon';
import { conciergeCards, type ConciergeCard } from '../../sidepanel/ask/concierge';
import { ASK_VERBS, type WarmRead } from '../../sidepanel/ask/registry';
import { VERB_ORDER } from '../../sidepanel/ask/grammar';
import { INITIAL_ASK_STATE, type AskState } from '../../sidepanel/ask/reducer';
import { thenChips } from '../../sidepanel/ask/then';
import type { AccessAnswer, ComposeAnswer } from '../../sidepanel/ask/answers';
import { accessPaths } from '../../sidepanel/ask/accessPaths';
import type { EntityRef, SlotMap, SlotValue } from '../../sidepanel/ask/slots';
import type { Suggestion } from '../../sidepanel/ask/suggest';
import type { UseHomeAsk } from '../../sidepanel/hooks/useHomeAsk';
import type { HomePinned, PinFilter } from '../../sidepanel/hooks/useHomePinned';
import type { EntityFactsRead } from '../../sidepanel/hooks/useEntityFacts';
import type { EntityFacts } from '../../sidepanel/entityFacts/entityFacts';
import type { JumpResult, UseJumpResolverResult } from '../../sidepanel/hooks/useJumpResolver';
import { costSentence } from '../../sidepanel/selection/verbs/costSentence';
import {
  discoverAttributeBreakdowns,
  rankAttributes,
} from '../../sidepanel/components/members/memberAnalytics';
import { indexRulesByAttribute } from '../../shared/rules/groupAttributeIndex';
import { formatRuleForDisplay } from '../../shared/ruleUtils';
import type { OktaUser } from '../../shared/types';
import type { WorkingSetRef } from '../../shared/storage/workingSetStore';
import {
  DEMO_COMPARISON_PAIR,
  DEMO_ONBOARDING_USER,
  demoUsersById,
} from '../../sidepanel/demo/users';
import { currentUserById } from '../../sidepanel/demo/state';
import { demoGroupMembers, demoUserGroups, GROUP } from '../../sidepanel/demo/memberships';
import { DEMO_ORIGIN, fakeId } from '../../sidepanel/demo/org';
import {
  currentGroupsById,
  demoAppGroups,
  demoApps,
  demoRules,
  DEMO_HERO_GROUP_ID,
} from '../../sidepanel/demo/snapshot';

const noop = () => {};

/** A count with its noun, so no caption reads "1 walks". */
const phrase = (n: number, one: string, many: string): string =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Throws rather than renders a blank: every id here is fixed by the demo org. */
function present<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error(`Demo ${what} is missing`);
  return value;
}

/* ------------------------------------------------------------------------ */
/* The demo org, as Home would see it                                        */
/* ------------------------------------------------------------------------ */

const groupsById = currentGroupsById();
const groupRef = (id: string): EntityRef => {
  const group = present(groupsById.get(id), `group ${id}`);
  return { kind: 'group', id, name: group.profile?.name ?? id };
};
const userRef = (user: OktaUser): EntityRef => ({
  kind: 'user',
  id: user.id,
  name: `${user.profile.firstName} ${user.profile.lastName}`,
});

/** The group the reader scenes are on: Engineering - All. */
const engineering = groupRef(DEMO_HERO_GROUP_ID);
/** The person the Users chapter follows, here a search hit and a pin. */
const amaraUser = present(demoUsersById.get(DEMO_COMPARISON_PAIR.left), 'user Amara');
const amara = userRef(amaraUser);
/** The new hire the show follows, whose department is mistyped. */
const priyaUser = present(demoUsersById.get(DEMO_ONBOARDING_USER), 'user Priya');
const priya = userRef(priyaUser);

/** The rules that fill a group, in the shape the panel's checks read. */
const feedingRules = (groupId: string) =>
  demoRules
    .filter((rule) => rule.actions?.assignUserToGroups?.groupIds.includes(groupId))
    .map((rule) => formatRuleForDisplay(rule));

/** The reader's hour, read once, as the panel reads it. */
const useHour = (): number => useState(() => new Date().getHours())[0];

/* ------------------------------------------------------------------------ */
/* Compose: what is inside Engineering - All                                 */
/* ------------------------------------------------------------------------ */

/**
 * The Compose answer the reader scene shows, joined the way the engine joins
 * it: every member, ranked by how their attributes split, with the rules that
 * fill the group counted against the attributes they read.
 */
const engineeringMembers: OktaUser[] = (demoGroupMembers().get(engineering.id) ?? []).map((id) =>
  present(currentUserById(id), `user ${id}`),
);
const engineeringRuleIndex = indexRulesByAttribute(feedingRules(engineering.id));
const engineeringRanked = rankAttributes(
  discoverAttributeBreakdowns(engineeringMembers),
  (key) => (engineeringRuleIndex.get(key) ?? []).length,
);
const composeAnswer: ComposeAnswer = {
  verb: 'compose',
  group: engineering,
  completeness: 'complete',
  memberCount: engineeringMembers.length,
  signals: engineeringRanked.filter((entry) => entry.flagged),
  quiet: engineeringRanked.filter((entry) => !entry.flagged),
  ruleCoupling: 'checked',
  established: [engineering],
};
const composeSlots: SlotMap = { grp: engineering };

/* ------------------------------------------------------------------------ */
/* Access: can Priya reach GitHub Enterprise                                 */
/* ------------------------------------------------------------------------ */

/** The app the show asks about: GitHub Enterprise, which only a rule-fed group grants. */
const githubApp: EntityRef = (() => {
  const id = fakeId('0oa', 3);
  const label = demoApps.find((candidate) => candidate.id === id)?.label;
  return { kind: 'app', id, name: present(label, 'app GitHub Enterprise') };
})();

/** Every group the app is assigned to, typed, as `expand=group` returns them. */
const githubGranting = demoAppGroups
  .filter(({ appId }) => appId === githubApp.id)
  .map(({ assignment }) => ({
    ref: groupRef(assignment.id),
    type: present(groupsById.get(assignment.id), `group ${assignment.id}`).type,
  }));

/**
 * Priya assessed whole, with her complete group list, against every rule that
 * fills a group the app is assigned to: the same paths the Access engine
 * builds once its reads are in.
 */
const priyaAssessed = {
  user: present(currentUserById(priya.id), 'user Priya'),
  groupContext: (demoUserGroups().get(priya.id) ?? []).map((id) => ({
    id,
    name: groupRef(id).name,
  })),
};
const githubPaths = accessPaths(
  githubGranting,
  demoRules.map((rule) => formatRuleForDisplay(rule)),
  priyaAssessed,
);

/**
 * The rule the answer ends on, and the clause Priya fails in it. The show
 * argues from a failing clause, so a demo org that stops producing one is a
 * fixture bug, not a different answer to caption.
 */
const failingRule = (() => {
  const first = githubPaths.paths[0];
  const fails =
    first?.feed === 'rules' ? first.rules.find((r) => r.verdict.kind === 'fails') : undefined;
  if (!first || !fails || fails.verdict.kind !== 'fails' || fails.verdict.clauses.length !== 1) {
    throw new Error('Demo Access answer does not end on one failing clause');
  }
  return { group: first.group, rule: fails.rule, clause: fails.verdict.clauses[0] };
})();

const accessAnswer: AccessAnswer = {
  verb: 'access',
  user: priya,
  app: githubApp,
  completeness: 'complete',
  outcome: { kind: 'no', ...githubPaths },
  established: [priya, githubApp, ...githubPaths.paths.map((path) => path.group)],
};
const accessSlots: SlotMap = { u1: priya, tgt: githubApp };

/* ------------------------------------------------------------------------ */
/* The Ask card's state                                                      */
/* ------------------------------------------------------------------------ */

/** What running a question quotes, given the reads already in memory. */
const quoteFor = (verb: AskState['verb'], slots: SlotMap, warm: readonly WarmRead[] = []) =>
  ASK_VERBS[verb].cost(slots, demoCostFacts(warm));

/** The reads each run made, so the quote after it is the one the panel shows. */
const COMPOSE_READS: WarmRead[] = [
  { kind: 'group-members', groupId: engineering.id },
  { kind: 'group-rules' },
];
const ACCESS_READS: WarmRead[] = [
  { kind: 'user-apps', userId: priya.id },
  { kind: 'app-groups', appId: githubApp.id },
  { kind: 'group-rules' },
];

/** The Access quote before Run, for the beat that states it. */
const accessQuote = quoteFor('access', accessSlots);
const accessWalks = (accessQuote.walks ?? []).reduce((sum, walk) => sum + walk.count, 0);

/**
 * The card's state and verbs as `useHomeAsk` would hand them over. Every verb
 * goes to a `noop`: a frame is read, not run.
 */
function askOf(state: Partial<AskState>, rest: Partial<UseHomeAsk> = {}): UseHomeAsk {
  return {
    state: { ...INITIAL_ASK_STATE, ...state },
    verbs: VERB_ORDER,
    ready: false,
    cost: costSentence({ requests: 0, writes: 0 }),
    chips: [],
    history: [],
    suggestions: [],
    attributes: { status: 'loading' },
    retryAttributes: noop,
    scoped: { kind: 'none' },
    unscope: noop,
    pickVerb: noop,
    fill: noop,
    clear: noop,
    focusSlot: noop,
    run: noop,
    ask: noop,
    tap: noop,
    ...rest,
  };
}

/** What the app picker offers before anything is typed: GitHub Enterprise, open lately. */
const appSuggestions: Suggestion[] = [{ ref: githubApp, source: 'recent' }];

/** The Ask card in each pose the show takes it through. */
function showAsk(beat: number): UseHomeAsk {
  const provenance = { u1: 'page' as const, tgt: 'reader' as const };
  if (beat === 2) {
    return askOf(
      { verb: 'access', slots: { u1: priya }, provenance: { u1: 'page' }, activeSlot: 'tgt' },
      { suggestions: appSuggestions, cost: costSentence(quoteFor('access', { u1: priya })) },
    );
  }
  const base = { verb: 'access' as const, slots: accessSlots, provenance };
  if (beat === 3) return askOf(base, { ready: true, cost: costSentence(accessQuote) });
  return askOf(
    { ...base, run: { status: 'done', answer: accessAnswer }, runId: 1 },
    {
      ready: true,
      cost: costSentence(quoteFor('access', accessSlots, ACCESS_READS)),
      chips: thenChips(accessAnswer),
    },
  );
}

/* ------------------------------------------------------------------------ */
/* The marker-to-legend tie                                                  */
/* ------------------------------------------------------------------------ */

interface HotState {
  hot: number | null;
  setHot: React.Dispatch<React.SetStateAction<number | null>>;
}

const HotContext = createContext<HotState>({ hot: null, setHot: noop });

/** Holds which marker (by number) the reader is on, for one scene. */
const HotScope: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hot, setHot] = useState<number | null>(null);
  const value = useMemo(() => ({ hot, setHot }), [hot]);
  return <HotContext.Provider value={value}>{children}</HotContext.Provider>;
};

/** Pointer and focus handlers that mark `n` hot while the reader is on it. */
function useHot(n: number) {
  const { hot, setHot } = useContext(HotContext);
  return {
    isHot: hot === n,
    handlers: {
      onPointerEnter: () => setHot(n),
      onPointerLeave: () => setHot((current) => (current === n ? null : current)),
      onFocus: () => setHot(n),
      onBlur: (event: React.FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setHot((current) => (current === n ? null : current));
        }
      },
    },
  };
}

/**
 * The framed side of the tie. Goes directly inside a `Marker`, so the shell's
 * dot is its next sibling: when hot, the wrapper rings itself and the dot grows
 * a halo, both on the instant duration. The ring is a shadow, so the element
 * the dot points at stays exactly where it was.
 */
const HotTarget: React.FC<{ n: number; children: React.ReactNode }> = ({ n, children }) => {
  const { isHot, handlers } = useHot(n);
  return (
    <div
      data-guide-target={n}
      data-hot={isHot || undefined}
      className="rounded-md ring-primary-highlight ring-offset-1 ring-offset-canvas transition-shadow duration-(--dur-instant) ease-(--ease-standard) data-hot:ring-2 [&+span]:transition-shadow [&+span]:duration-(--dur-instant) [&[data-hot]+span]:ring-4 [&[data-hot]+span]:ring-primary-highlight"
      {...handlers}
    >
      {children}
    </div>
  );
};

/**
 * The legend side of the tie: the sentence tints when its marker is hot. The
 * padding is constant and the tint clones across wrapped lines, so the text
 * never shifts.
 */
const HotText: React.FC<{ n: number; children: React.ReactNode }> = ({ n, children }) => {
  const { isHot, handlers } = useHot(n);
  return (
    <span
      data-guide-legend={n}
      data-hot={isHot || undefined}
      className="-mx-1.5 -my-0.5 block box-decoration-clone rounded px-1.5 py-0.5 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-hot:bg-primary-light"
      {...handlers}
    >
      {children}
    </span>
  );
};

/* ------------------------------------------------------------------------ */
/* The frames                                                                */
/* ------------------------------------------------------------------------ */

/** A card's glyph, as the greeting picks it. */
const iconOf = (card: ConciergeCard): IconType =>
  card.kind === 'pin' ? 'pin' : VERB_ICON[card.ask.verb];

/**
 * The greeting with its cards, or without them while a beat holds them back.
 * Choosing a card goes nowhere: the stage is watched, and the reader scene's
 * cards are read.
 */
const Greeting: React.FC<{ page: EntityRef; cards: boolean }> = ({ page, cards }) => {
  const hour = useHour();
  const concierge = useMemo(() => conciergeFor(page, hour), [page, hour]);
  return (
    <ConciergeGreeting
      concierge={cards ? concierge : { ...concierge, cards: [] }}
      connected
      show={false}
      onShowDone={noop}
      invite={false}
      onOpenGuide={noop}
      onDismissInvite={noop}
      onChoose={noop}
    />
  );
};

/** The jump bar at rest: nothing typed, nothing sent. */
const idleJump = (query: string, setQuery: (q: string) => void): UseJumpResolverResult => ({
  query,
  setQuery,
  mode: 'idle',
  results: [],
  error: null,
  isIdQuery: false,
  resolution: null,
  submit: noop,
  clear: () => setQuery(''),
});

/** What the jump bar answers for "eng": a group, the rule that fills it, and a person. */
const engineeringRule = present(feedingRules(engineering.id)[0], 'rule for Engineering - All');
const jumpHits: JumpResult[] = [
  {
    kind: 'group',
    id: engineering.id,
    name: engineering.name,
    secondary: groupsById.get(engineering.id)?.profile?.description,
  },
  {
    kind: 'rule',
    id: engineeringRule.id,
    name: engineeringRule.name,
    secondary: engineeringRule.conditionExpression,
  },
  { kind: 'user', id: amara.id, name: amara.name, secondary: amaraUser.profile.login },
];

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/**
 * The beats, top to bottom the way the tab lays them out, at the rung gap the
 * tab stacks its regions with. Every caption names what its pose puts on
 * screen, so a reader who pauses on one can check it. Holds are multiples of
 * `--dur-tell`; the floor is the height of the finished pose, so no beat moves
 * the frame.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Home',
  minHeight: 900,
  beats: [
    { caption: `Home opens on the page you are on. Here, ${priya.name}.`, hold: 2 },
    {
      caption: `Three questions about ${priya.name}, each saying what you still choose.`,
      hold: 3,
    },
    {
      caption: `Choose Access and it lands in Ask with ${priya.name} filled in. You choose the app.`,
      hold: 3,
    },
    {
      caption: `${githubApp.name} chosen, Ask states what Run will spend before you press it: ${phrase(accessWalks, 'walk', 'walks')} and ${phrase(accessQuote.requests, 'request', 'requests')}.`,
      hold: 3,
    },
    {
      caption: `No. ${githubApp.name} is assigned to ${failingRule.group.name}, and ${priya.name} fails one clause of the rule that fills it: ${failingRule.clause}.`,
    },
  ],
  render: (beat) => (
    <div className="flex flex-col gap-(--sp-rung)">
      <Greeting page={priya} cards={beat >= 1} />
      <JumpBar
        jump={idleJump('', noop)}
        onSelect={noop}
        canReach={() => true}
        oktaOrigin={DEMO_ORIGIN}
      />
      {beat >= 2 ? (
        <Assemble>
          <AskCard ask={showAsk(beat)} searchers={{}} isActive />
        </Assemble>
      ) : null}
    </div>
  ),
};

/* ------------------------------------------------------------------------ */
/* The reader scenes                                                         */
/* ------------------------------------------------------------------------ */

/** The concierge on Engineering - All, its cards listed apart so a marker can point at them. */
const ConciergeFrame: React.FC = () => {
  const hour = useHour();
  const { cards } = useMemo(() => conciergeFor(engineering, hour), [hour]);
  return (
    <div className="flex flex-col gap-4">
      <Marker n={1} align="top">
        <HotTarget n={1}>
          <Greeting page={engineering} cards={false} />
        </HotTarget>
      </Marker>
      <Marker n={2} align="top">
        <HotTarget n={2}>
          <ul aria-label="Suggested questions" className="space-y-2">
            {cards.map(({ key, card, text, how }) => (
              <li key={key}>
                <RecommendationCard text={text} how={how} icon={iconOf(card)} onChoose={noop} />
              </li>
            ))}
          </ul>
        </HotTarget>
      </Marker>
    </div>
  );
};

/** The search field, typed into locally, and what it answers for "eng". */
const SearchFrame: React.FC = () => {
  const [query, setQuery] = useState('');
  return (
    <div className="flex flex-col gap-2">
      <Marker n={1}>
        <HotTarget n={1}>
          <JumpBar
            jump={idleJump(query, setQuery)}
            onSelect={noop}
            canReach={() => true}
            oktaOrigin={DEMO_ORIGIN}
          />
        </HotTarget>
      </Marker>
      <Marker n={2} align="top">
        <HotTarget n={2}>
          <ul className="space-y-1">
            {jumpHits.map((result) => (
              <li key={result.id}>
                <JumpResultRow result={result} onSelect={noop} oktaOrigin={DEMO_ORIGIN} />
              </li>
            ))}
          </ul>
        </HotTarget>
      </Marker>
    </div>
  );
};

/**
 * The concierge's first card, landed and run: one card, because two `Ask`
 * regions on a page are two landmarks with one name. The answer is poke-able:
 * open an attribute and tap a value, and the follow-ups under it change to
 * carry that value, from the same `thenChips` the panel runs.
 */
const AskFrame: React.FC = () => {
  const [tapped, setTapped] = useState<SlotValue | undefined>(undefined);
  const ask = askOf(
    {
      verb: 'compose',
      slots: composeSlots,
      provenance: { grp: 'page' },
      run: { status: 'done', answer: composeAnswer, tapped },
      runId: 1,
    },
    {
      ready: true,
      cost: costSentence(quoteFor('compose', composeSlots, COMPOSE_READS)),
      chips: thenChips(composeAnswer, tapped),
      tap: (value) => setTapped(value ?? undefined),
    },
  );
  return (
    <Marker n={1} align="top">
      <HotTarget n={1}>
        <AskCard ask={ask} searchers={{}} isActive />
      </HotTarget>
    </Marker>
  );
};

/** The pins the reader scene holds: two groups and a person. */
const HOUR = 60 * 60 * 1000;
const PINS: WorkingSetRef[] = [
  { ...groupRef(fakeId('00g', GROUP.awsProdAdmin)), lastSeenAt: Date.now() - 3 * HOUR },
  { ...amara, lastSeenAt: Date.now() - 26 * HOUR },
  { ...groupRef(fakeId('00g', GROUP.security)), lastSeenAt: Date.now() - 50 * HOUR },
];

/** When each pin was read: a minute ago. */
const READ_AT = Date.now() - 60 * 1000;

/** What one read of a pin establishes, from the demo org. */
function factsOf(pin: WorkingSetRef): EntityFacts {
  if (pin.kind === 'group') {
    const group = present(groupsById.get(pin.id), `group ${pin.id}`);
    return {
      kind: 'group',
      name: pin.name,
      type: group.type,
      memberCount: group._embedded?.stats?.usersCount ?? null,
      membershipChanged: group.lastMembershipUpdated ?? null,
    };
  }
  if (pin.kind === 'user') {
    const user = present(currentUserById(pin.id), `user ${pin.id}`);
    return {
      kind: 'user',
      name: pin.name,
      status: user.status,
      department: user.profile.department ?? null,
      lastSignIn: user.lastLogin ? { kind: 'at', at: user.lastLogin } : { kind: 'never' },
      textAttributes: Object.fromEntries(
        Object.entries(user.profile).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string',
        ),
      ),
    };
  }
  throw new Error(`The demo pins hold no ${pin.kind}`);
}

const keyOf = (pin: Pick<WorkingSetRef, 'kind' | 'id'>) => `${pin.kind}:${pin.id}`;

/**
 * Pinned, held in this frame's state the way `useHomePinned` holds it: the
 * filter, the selected pin, and an Unpin that offers Undo. Each pin's read is
 * the demo org's, already back.
 */
function usePinnedFrame(): HomePinned {
  const [pins, setPins] = useState(PINS);
  const [chosen, setFilter] = useState<PinFilter>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [released, setReleased] = useState<{ pin: WorkingSetRef; at: number } | null>(null);

  const kinds = [...new Set(pins.map((pin) => pin.kind))];
  const filter: PinFilter = chosen !== 'all' && !kinds.includes(chosen) ? 'all' : chosen;
  const shown = filter === 'all' ? pins : pins.filter((pin) => pin.kind === filter);
  const selected = shown.find((pin) => keyOf(pin) === selectedKey) ?? shown[0] ?? null;

  const detail: EntityFactsRead = {
    lookup: selected ? { kind: 'found', facts: factsOf(selected) } : null,
    isLoading: false,
    failed: false,
    readAt: selected ? READ_AT : null,
    refresh: noop,
  };
  const asks =
    selected && selected.kind !== 'rule'
      ? conciergeCards({ kind: selected.kind, id: selected.id, name: selected.name }).flatMap(
          (card) => (card.kind === 'ask' ? [card.ask] : []),
        )
      : [];

  return {
    total: pins.length,
    kinds,
    filter,
    setFilter: (next) => {
      setFilter(next);
      setSelectedKey(null);
    },
    shown,
    selected,
    select: (pin) => setSelectedKey(keyOf(pin)),
    detail,
    readable: true,
    asks,
    unpin: {
      released: released?.pin ?? null,
      unpin: (pin) => {
        const at = pins.findIndex((p) => keyOf(p) === keyOf(pin));
        const after = shown[shown.indexOf(pin) + 1] ?? shown[shown.indexOf(pin) - 1];
        setSelectedKey(after ? keyOf(after) : null);
        setPins(pins.filter((p) => keyOf(p) !== keyOf(pin)));
        setReleased({ pin, at });
      },
      undo: () => {
        if (!released) return;
        setPins((all) => [...all.slice(0, released.at), released.pin, ...all.slice(released.at)]);
        setSelectedKey(keyOf(released.pin));
        setReleased(null);
      },
      dismiss: () => setReleased(null),
    },
  };
}

const PinnedFrame: React.FC = () => {
  const pinned = usePinnedFrame();
  return (
    <Marker n={1} align="top">
      <HotTarget n={1}>
        <PinnedCard pinned={pinned} onAsk={noop} canOpen={() => true} onOpen={noop} />
      </HotTarget>
    </Marker>
  );
};

/* ------------------------------------------------------------------------ */
/* The chapter                                                               */
/* ------------------------------------------------------------------------ */

const engineeringCount = groupsById.get(engineering.id)?._embedded?.stats?.usersCount ?? 0;

const HomeChapter: React.FC = () => (
  <ChapterPage id="home" show={SHOW}>
    <HotScope>
      <Scene
        title="Concierge"
        intro="The top of Home knows where you are. Open a user, a group or an app in the Okta admin console and the panel greets you, names it, and offers three questions about it. Rest on a number to light the sentence beside it."
        legend={[
          {
            text: (
              <HotText n={1}>
                The line names the page you are on. For a group it adds the member count once Okta
                has reported it: here, {phrase(engineeringCount, 'member', 'members')}.
              </HotText>
            ),
          },
          {
            text: (
              <HotText n={2}>
                Each card is a question with this page already in it. A card ready to run says what
                it will spend; one with a blank left says what you choose. Pin keeps the page on
                Home and sends nothing.
              </HotText>
            ),
          },
        ]}
        outro="The first time Home opens, the greeting types itself once, and an invitation to this guide waits under it until you open the guide or dismiss it. A page no question can take, a policy or the dashboard, gets the greeting and no cards."
      >
        <ConciergeFrame />
      </Scene>
    </HotScope>

    <HotScope>
      <Scene
        title="Search"
        intro="Under the greeting is one field for the whole org. It searches names and emails as you type, and resolves a pasted Okta id exactly."
        legend={[
          {
            text: (
              <HotText n={1}>
                Type three characters and your org is searched; type fewer and nothing is sent.
                Paste an id instead, press Enter, and only that entity is resolved.
              </HotText>
            ),
          },
          {
            text: (
              <HotText n={2}>
                One search, three kinds of answer: the group, the rule that fills it, the person.
                Each row wears its kind on the left and names the tab it opens on the right.
              </HotText>
            ),
          },
        ]}
      >
        <SearchFrame />
      </Scene>
    </HotScope>

    <HotScope>
      <Scene
        title="Sentence and Answer"
        intro="Ask is a sentence with blanks. Pick one of five verbs (Compare, Access, Compose, Build, Find) and fill its blanks; each takes one kind of thing. Type a name into a blank and pick from the list it drops; an attribute blank opens a picker under the sentence instead. Here the concierge's first card has landed and run: what is inside Engineering - All."
        legend={[
          {
            text: (
              <HotText n={1}>
                The page filled its own blank and nothing else. The answer reads all{' '}
                {phrase(composeAnswer.memberCount, 'member', 'members')} and names what stands out,
                with the reason. Open an attribute and tap a value: the questions under Then carry
                that value, and nothing the answer did not establish.
              </HotText>
            ),
          },
        ]}
        outro="Before Run, the line under the sentence states what it will spend; while the roster and the rules are still in memory, running it again costs nothing. Run reads through the same queue as everything else in the panel, so a long walk shows in the activity bar with its own Cancel. An answer that could not read everything it needs says what it is missing instead of answering."
      >
        <AskFrame />
      </Scene>
    </HotScope>

    <HotScope>
      <Scene
        title="Pins"
        intro="Pin a group or a user from the corner of its header, or a group from the concierge's Pin card, and it stays on Home until you unpin it. Until you pin something, this card is not there."
        legend={[
          {
            text: (
              <HotText n={1}>
                Pins sit on a rail; with more than one kind pinned, the filter above it narrows the
                rail. The selected pin is read once and described below it, with the time of the
                read and the questions it can start. Unpin offers Undo.
              </HotText>
            ),
          },
        ]}
      >
        <PinnedFrame />
      </Scene>
    </HotScope>
  </ChapterPage>
);

export default HomeChapter;
