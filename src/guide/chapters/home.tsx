/**
 * @module guide/chapters/home
 * @description The Home chapter: what can the panel do here, and where does it.
 *
 * @remarks
 * - The show takes one subject from offer to use, on the page of the demo org's new hire, Priya
 *   Achterberg: Home opens on its kinds with the Okta tab's chip offering her, Use here makes her
 *   Home's subject and every Users row takes her name, and on Groups the tasks that involve her
 *   come first, under her name.
 * - Three scenes, in the order a reader meets the tab: the search field at the top, the tasks
 *   under it (Spine, with a group offered by the Okta tab), and the pins (titled Pins, because a
 *   scene called Pinned would be a second landmark named like the card).
 * - Every frame is a real leaf component under the frame rule (`docs/guide.md`): nothing here,
 *   or anything it imports, reaches the API, storage, or `chrome`. The hooks that drive Home
 *   (`useHomeSubject`, `useHomePinned`) read Okta or storage, so the frames are fed the values
 *   those hooks would hand over, built from the demo org by the same pure functions: the task
 *   rows from the task registry (`parts/homeSpine`).
 * - Each scene ties its markers to its legend rows, one marker per row: rest on a marked element
 *   and its sentence tints, rest on the sentence and the element rings. Where one leaf owns
 *   everything a scene explains (Spine, the Pinned card), the scene keeps one row, because a row
 *   with no element to ring breaks the tie.
 * - The tie is local state in this file, so the shell's `Marker` and `Legend` contracts stay as
 *   they are. Nothing moves: a ring and a tint on the instant duration, and the dot keeps its
 *   place.
 * - Every frame carries the chrome the panel carries there and no more.
 *
 * @see docs/guide.md
 */
import React, { createContext, useContext, useMemo, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import GuideSpine from './parts/homeSpine';
import JumpBar from '../../sidepanel/components/home/JumpBar';
import JumpResultRow from '../../sidepanel/components/home/JumpResultRow';
import PinnedCard from '../../sidepanel/components/home/pinned/PinnedCard';
import type { HomePinned } from '../../sidepanel/hooks/useHomePinned';
import type { JumpResult, UseJumpResolverResult } from '../../sidepanel/hooks/useJumpResolver';
import { formatRuleForDisplay } from '../../shared/ruleUtils';
import type { OktaUser } from '../../shared/types';
import type { WorkingSetRef } from '../../shared/storage/workingSetStore';
import {
  DEMO_COMPARISON_PAIR,
  DEMO_ONBOARDING_USER,
  demoUsersById,
} from '../../sidepanel/demo/users';
import { GROUP } from '../../sidepanel/demo/memberships';
import { DEMO_ORIGIN, fakeId } from '../../sidepanel/demo/org';
import { currentGroupsById, demoRules, DEMO_HERO_GROUP_ID } from '../../sidepanel/demo/snapshot';

/** An entity the frames name: its kind, id and display name. */
interface EntityRef {
  kind: 'user' | 'group';
  id: string;
  name: string;
}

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

/** The jump bar at rest: nothing typed, nothing sent. */
const idleJump = (query: string, setQuery: (q: string) => void): UseJumpResolverResult => ({
  query,
  setQuery,
  mode: 'idle',
  results: [],
  error: null,
  failure: null,
  retry: () => {},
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
    {
      caption: `Home lists what the panel can do, by kind. The Okta tab is on ${priya.name}.`,
      hold: 2,
    },
    {
      caption: `Use here makes ${priya.name} Home’s subject: every Users row takes her name.`,
      hold: 3,
    },
    {
      caption: `On Groups, the tasks that involve ${priya.name} come first, under her name.`,
    },
  ],
  render: (beat) => (
    <div className="flex flex-col gap-(--sp-rung)">
      <JumpBar
        jump={idleJump('', noop)}
        onSelect={noop}
        canReach={() => true}
        oktaOrigin={DEMO_ORIGIN}
      />
      {/* Keyed by pose: the frame's subject and kind are its own state, set once per pose. */}
      <GuideSpine
        key={beat >= 2 ? 'groups' : beat >= 1 ? 'in-use' : 'offered'}
        initialKind={beat >= 2 ? 'groups' : 'users'}
        offer={{ kind: 'user', id: priya.id, name: priya.name }}
        subject={beat >= 1 ? { kind: 'user', id: priya.id, name: priya.name } : null}
      />
    </div>
  ),
};

/* ------------------------------------------------------------------------ */
/* The reader scenes                                                         */
/* ------------------------------------------------------------------------ */

/** Spine on the demo org, the Okta tab on Engineering - All, offered by the chip. */
const TasksFrame: React.FC = () => (
  <Marker n={1} align="top">
    <HotTarget n={1}>
      <GuideSpine offer={{ kind: 'group', id: engineering.id, name: engineering.name }} />
    </HotTarget>
  </Marker>
);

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

/** The pins the reader scene holds: two groups and a person. */
const HOUR = 60 * 60 * 1000;
const PINS: WorkingSetRef[] = [
  { ...groupRef(fakeId('00g', GROUP.awsProdAdmin)), lastSeenAt: Date.now() - 3 * HOUR },
  { ...amara, lastSeenAt: Date.now() - 26 * HOUR },
  { ...groupRef(fakeId('00g', GROUP.security)), lastSeenAt: Date.now() - 50 * HOUR },
];

const keyOf = (pin: Pick<WorkingSetRef, 'kind' | 'id'>) => `${pin.kind}:${pin.id}`;

/**
 * Pinned, held in this frame's state the way `useHomePinned` holds it: the
 * pins, and an Unpin that offers Undo.
 */
function usePinnedFrame(): HomePinned {
  const [pins, setPins] = useState(PINS);
  const [released, setReleased] = useState<{ pin: WorkingSetRef; at: number } | null>(null);

  return {
    total: pins.length,
    pins,
    unpin: {
      released: released?.pin ?? null,
      unpin: (pin) => {
        const at = pins.findIndex((p) => keyOf(p) === keyOf(pin));
        setPins(pins.filter((p) => keyOf(p) !== keyOf(pin)));
        setReleased({ pin, at });
      },
      undo: () => {
        if (!released) return;
        setPins((all) => [...all.slice(0, released.at), released.pin, ...all.slice(released.at)]);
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
        <PinnedCard pinned={pinned} canOpen={() => true} onOpen={noop} />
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
        title="Search"
        intro="The top of Home is one field for the whole org. It searches names and emails as you type, and resolves a pasted Okta id exactly."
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
        title="Tasks"
        intro="Under the search field, Home lists what the panel can do in your org, by kind: Users, Groups, Apps, Rules and Policies down the left edge, the chosen kind’s tasks beside them. Each task leads to the page or check that answers it; nothing changes in Okta until you confirm there."
        legend={[
          {
            text: (
              <HotText n={1}>
                Press a task and Home asks which one you mean: the Okta tab’s page first, then your
                pins, then a search. The chip at the foot of the kinds is the Okta tab’s user or
                group; open it and press Use here, and every task of that kind takes its name. Here
                the tab is on {engineering.name}: using it reads its member count, once, so the
                roster tasks can say what they will read:{' '}
                {phrase(engineeringCount, 'member', 'members')}.
              </HotText>
            ),
          },
        ]}
        outro="With a subject in use, the other kinds lift the tasks that involve it to the top, under its name. Stop using lets it go, and so does closing the Okta tab. With no Okta tab, or with the session signed out, there is no search, the kinds still switch, and the tasks are plain text. The first time Home opens, an invitation to this guide waits above the tasks until you open the guide or dismiss it."
      >
        <TasksFrame />
      </Scene>
    </HotScope>

    <HotScope>
      <Scene
        title="Pins"
        intro="Pin a user, group, app or rule from the Menu while its page is open, and it stays on Home until you unpin it. Until you pin something, this list is not there."
        legend={[
          {
            text: (
              <HotText n={1}>
                Each pin is one row: its kind, its name, and Unpin at the end. Tap the row to open
                it on its own page, where its facts and questions live. Unpin offers Undo.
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
