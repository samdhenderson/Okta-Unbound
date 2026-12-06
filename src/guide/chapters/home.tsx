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
 * - The tie is local state in `home/hot`, so the shell's `Marker` and `Legend` contracts stay as
 *   they are. Nothing moves: a ring and a tint on the instant duration, and the dot keeps its
 *   place.
 * - Every frame carries the chrome the panel carries there and no more.
 *
 * @see docs/guide.md
 */
import React from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import GuideSpine from './parts/homeSpine';
import JumpBar from '../../sidepanel/components/home/JumpBar';
import { DEMO_ORIGIN } from '../../sidepanel/demo/org';
import { engineering, engineeringCount, idleJump, noop, priya } from './home/fixtures';
import { PinnedFrame, SearchFrame, TasksFrame } from './home/frames';
import { HotScope, HotText } from './home/hot';

/** A count with its noun, so no caption reads "1 walks". */
const phrase = (n: number, one: string, many: string): string =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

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
/* The chapter                                                               */
/* ------------------------------------------------------------------------ */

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
