/**
 * @module guide/chapters/launchpad
 * @description The Launchpad chapter: get anywhere in two keystrokes.
 *
 * The show opens on the panel as a reader leaves it, Home under the panel top
 * with the concierge's greeting already on screen. The real `Launchpad` then
 * opens over it, three letters go into its field and the "searching" line
 * holds while the org is searched, then the rows land under their headings.
 * The panel top stays mounted across the beats; only its props change.
 *
 * Two reader scenes follow, both the real panel top with its launchpad open
 * (`parts/panelTop`): once as it opens on a group, every group of the launch
 * view in place, and once mid search, with rows from the org grouped by kind.
 * Each frame is a real leaf component fed fixtures, under the frame rule
 * (`docs/guide.md`): nothing here, or anything it imports, reaches the API,
 * storage, or `chrome`.
 *
 * The things each legend row describes live inside the launchpad, where a
 * chapter cannot wrap them in a `Marker`. So this chapter paints its own
 * numbered dots, from a stylesheet scoped to it: each legend row names a spot
 * on the frame by selector, and the dot lands in the launchpad's left padding
 * beside that spot, the way `Marker` lands in the stage gutter. The same ties
 * light both ways: rest on a legend row, or hover or Tab to the thing it
 * describes, and both ends light. The tie is pure CSS (`:has()`), and it only
 * ever paints an outline or a tint. Nothing moves.
 *
 * Both frames are poke-able: the launchpad is the panel's own, driven by the
 * panel's own `useLaunchpad`, and typing drives a stand-in for the org search.
 */
import React, { useMemo, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import Assemble from '../show/Assemble';
import ConciergeGreeting from '../../sidepanel/components/home/concierge/ConciergeGreeting';
import { conciergeFor } from '../fixtures/concierge';
import { GuidePanelTop, PanelTopFrame } from './parts/panelTop';
import { ENGINEERING, SEARCH_HITS, groupsFor } from './parts/panelTopFixtures';
import type { LaunchpadSearchStatus } from '../../sidepanel/components/panelTop/launchpadModel';

const noop = () => {};

/* ------------------------------------------------------------------------ */
/* The panel the launchpad opens over                                        */
/* ------------------------------------------------------------------------ */

/** The page the reader was on: Engineering, in the concierge's own words. */
const engineeringPage = { kind: 'group' as const, id: ENGINEERING.id, name: ENGINEERING.name };

/**
 * Home as a reader leaves it: the concierge's greeting on Engineering, with
 * its three cards, already on screen. It does not type itself here and offers
 * no invitation. It is not arriving, it is what was already there when you
 * reached for the chord, and words typing under the launchpad would pull the
 * eye off it.
 */
const HomeBackdrop: React.FC = () => {
  const [hour] = useState(() => new Date().getHours());
  const concierge = useMemo(() => conciergeFor(engineeringPage, hour), [hour]);
  return (
    <ConciergeGreeting
      concierge={concierge}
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

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/** What the show types into the field. */
const SHOW_QUERY = 'eng';

/** Which pose each beat holds: shut, open, searching, settled. */
const showStatus = (beat: number): LaunchpadSearchStatus => (beat >= 3 ? 'settled' : 'searching');

/**
 * The panel top over Home, then the launchpad over both from the second beat.
 * The search beat puts the letters in the field and holds the "searching"
 * line; the last beat lands the rows, one group at a time. The frame's floor is
 * the height the settled launchpad needs.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Launchpad',
  minHeight: 760,
  beats: [
    { caption: 'You are on Home. Press Command K, or Ctrl K off a Mac.', hold: 3 },
    { caption: 'The launchpad opens over Home, every section under Go to.', hold: 3 },
    { caption: 'Three letters in, and your org is searched.', hold: 3 },
    { caption: 'Rows from your org, grouped by kind, each heading counting its matches.' },
  ],
  render: (beat) => {
    const searching = beat >= 2;
    const status = showStatus(beat);
    return (
      <div className="flex flex-col gap-3">
        {/* The panel top spans the panel, so it spans the frame too: the negative
            margins cancel the lit stage's own padding (`px-3 py-3` in `Stage`). */}
        <div className="-mx-3 -mt-3">
          <Assemble selector='[role="menu"] > div > [role="group"][aria-labelledby]'>
            <PanelTopFrame
              place={{ section: 'home' }}
              open={beat >= 1}
              query={searching ? SHOW_QUERY : ''}
              searching={searching}
              status={searching ? status : 'idle'}
              groups={beat >= 3 ? groupsFor(SHOW_QUERY, status, SEARCH_HITS) : []}
            />
          </Assemble>
        </div>
        <HomeBackdrop />
      </div>
    );
  },
};

/* ------------------------------------------------------------------------ */
/* The reader scenes                                                         */
/* ------------------------------------------------------------------------ */

/**
 * One tie between a legend row and a spot on the frame. `hint` names the row
 * (its text is wrapped in `<Hint name>`); `targets` are selectors, relative to
 * the scene, for what the row describes; `dot` is the element that carries the
 * row's number, beside which the dot is painted; `on` is a list of conditions
 * on the scene that hold while the reader is on the target, by pointer or by
 * keyboard (default: the target is hovered, or it or something inside it holds
 * visible focus); `when` is an extra condition on the scene, for a target that
 * only holds in one state of the launchpad.
 *
 * `:has()` never nests, in CSS or here: a selector that does is dropped whole
 * by the browser, and the tie it belonged to never lights. `on` exists so a
 * target that needs `:has()` to name itself can state its condition another way.
 */
interface LegendTie {
  hint: string;
  targets: ReadonlyArray<string>;
  dot: string;
  on?: ReadonlyArray<string>;
  when?: string;
}

/**
 * The launch view's groups, in the order the launchpad stacks them with no
 * Okta tab offer above: Go to, the open entity's verbs, Jump back, Panel.
 * Positions, because a group's label is tied to it by a generated id.
 */
const launchGroup = (position: number) =>
  `[role="menu"] > div > [role="group"]:nth-child(${position})`;

/** The first frame: the launchpad as it opens on a group. */
const LAUNCH_TIES: ReadonlyArray<LegendTie> = [
  { hint: 'goto', targets: [launchGroup(1)], dot: launchGroup(1) },
  { hint: 'actions', targets: [launchGroup(2)], dot: launchGroup(2) },
  { hint: 'recents', targets: [launchGroup(3)], dot: launchGroup(3) },
  { hint: 'panel', targets: [launchGroup(4)], dot: launchGroup(4) },
];

/** A result group: the eyebrowed groups the search view stacks above its status line. */
const RESULT_GROUP = '[role="menu"] > div > [role="group"][aria-labelledby]';

/** The second frame: the launchpad mid search. */
const SEARCH_TIES: ReadonlyArray<LegendTie> = [
  // Every heading lights; the first group carries the number. A heading takes no
  // focus, so being on one is stated as: a result group is hovered.
  {
    hint: 'heading',
    targets: [`${RESULT_GROUP} > div:first-child`],
    dot: `${RESULT_GROUP}:first-child`,
    on: [`:has(${RESULT_GROUP}:hover)`],
  },
  // The tag at a row's right edge: the last span in an entity row. Every tag
  // lights; the first row carries the number. The tag takes no focus, so being
  // on its row counts as being on it.
  {
    hint: 'edge',
    targets: ['[data-entity-key] > span > span:last-child'],
    dot: `${RESULT_GROUP}:first-child [data-entity-key]`,
    on: [':has([data-entity-key]:is(:hover, :focus-visible))'],
  },
  // The key line under the results takes no focus either.
  {
    hint: 'keys',
    targets: ['[role="menu"] > div > div:last-child'],
    dot: '[role="menu"] > div > div:last-child',
  },
];

const SCENE = '.guide-launchpad-scene';
const LEGEND_ROW = '.guide-legend > li';

/**
 * The numbered dot, set the way `Marker` sets its own: the same size, colour,
 * type and shadow, so a reader cannot tell this chapter's dots from any other
 * chapter's. It sits in the launchpad's left padding (the mark column), clear
 * of the group it numbers, and takes no space, so nothing in the launchpad
 * moves to make room for it.
 */
const DOT_STYLE = [
  'position: absolute',
  'left: calc(var(--spacing) * -5.5)',
  'top: 50%',
  'translate: 0 -50%',
  'z-index: 10',
  'display: flex',
  'align-items: center',
  'justify-content: center',
  'width: calc(var(--spacing) * 5)',
  'height: calc(var(--spacing) * 5)',
  'border-radius: 9999px',
  'background-color: var(--color-primary)',
  'color: var(--color-white)',
  'font-size: 11px',
  'font-weight: 600',
  'line-height: 1',
  'box-shadow: var(--shadow-dock)',
  'pointer-events: none',
].join(';\n  ');

/**
 * The rules for one scene's ties. A tie is live while the reader rests on its
 * legend row, or on its target, or has tabbed into its target (`:focus-visible`,
 * so a mouse click does not pin a row lit). Live, the target takes an outline,
 * the legend row a tint, and the dot a halo; the dot and its number are always
 * painted. Rows are numbered in legend order: row one is dot one.
 */
function tieRules(scene: string, ties: ReadonlyArray<LegendTie>): string {
  const root = `${SCENE}[data-scene="${scene}"]`;
  return ties
    .flatMap(({ hint, targets, dot, on, when = '' }, index) => {
      const n = index + 1;
      const row = `[data-guide-hint="${hint}"]`;
      const onTarget =
        on ??
        targets.map(
          (target) => `:has(${target}:hover, ${target}:focus-visible, ${target} :focus-visible)`,
        );
      const live = `${root}${when}:is(${[`:has(${LEGEND_ROW}:hover ${row})`, ...onTarget].join(', ')})`;
      const outlined = targets.map((target) => `${live} ${target}`).join(',\n');
      return [
        `${root}${when} :is(${dot}) {\n  position: relative;\n}`,
        `${root}${when} :is(${dot})::before {\n  content: "${n}";\n  ${DOT_STYLE};\n}`,
        `${outlined} {\n  outline: 2px solid var(--color-primary);\n  outline-offset: 2px;\n  border-radius: var(--radius-md, 0.375rem);\n}`,
        `${live} ${LEGEND_ROW}:has(${row}) {\n  background-color: var(--color-primary-light);\n  box-shadow: 0 0 0 6px var(--color-primary-light);\n}`,
        `${live} :is(${dot})::before {\n  box-shadow: 0 0 0 4px var(--color-primary-light);\n}`,
      ];
    })
    .join('\n');
}

/**
 * The chapter's own stylesheet: the legend ties and dots above, plus the
 * lead-in on a legend row so its tint arrives on the panel's colour beat, and
 * the tint on the row you are resting on, so both ends of a tie light whichever
 * end you pick. The tint is a background and a spread shadow, never padding, so
 * the text never moves; the frame side is an outline, for the same reason. Both
 * collapse under reduced motion through the blanket rule in `tailwind.css`.
 */
const TIE_STYLES = [
  `${SCENE} ${LEGEND_ROW} {\n  border-radius: var(--radius-md, 0.375rem);\n  transition:\n    background-color var(--dur-instant) var(--ease-standard),\n    box-shadow var(--dur-instant) var(--ease-standard);\n}`,
  `${SCENE} ${LEGEND_ROW}:hover {\n  background-color: var(--color-primary-light);\n  box-shadow: 0 0 0 6px var(--color-primary-light);\n}`,
  tieRules('launch', LAUNCH_TIES),
  tieRules('search', SEARCH_TIES),
].join('\n');

/** Wraps a legend sentence so a tie can find it. */
const Hint: React.FC<{ name: string; children: React.ReactNode }> = ({ name, children }) => (
  <span data-guide-hint={name}>{children}</span>
);

/**
 * A key the reader presses: a `kbd` in the surrounding text's own face and
 * colour, with no pill, border or fill, the way the launchpad sets its own.
 */
const Key: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="font-sans">{children}</kbd>
);

/**
 * A reader scene's frame: the panel top on Engineering with the launchpad open,
 * on a floor the open launchpad fits inside.
 */
const LaunchpadFrame: React.FC<{ query?: string; floor: number }> = ({ query, floor }) => (
  <div style={{ minHeight: floor }}>
    <GuidePanelTop
      initial={{ section: 'groups', entity: ENGINEERING }}
      openOnMount
      initialQuery={query}
    />
  </div>
);

const LaunchpadChapter: React.FC = () => (
  <ChapterPage id="launchpad" show={SHOW}>
    <style>{TIE_STYLES}</style>

    <div className="guide-launchpad-scene" data-scene="launch">
      <Scene
        title="Launch View"
        intro={
          <>
            Press <Key>Cmd</Key> <Key>K</Key> on a Mac, or <Key>Ctrl</Key> <Key>K</Key> elsewhere,
            and the launchpad opens over the page you were reading, with the caret in its search
            field. Press the chord again, or Esc, to close it. The Menu button at the top left opens
            it too. Rest on a numbered line, or on the thing it describes, and both light.
          </>
        }
        legend={[
          {
            text: (
              <Hint name="goto">
                Go to lists every section. The one on screen is shaded, so the launchpad says where
                you are before it moves you.
              </Hint>
            ),
          },
          {
            text: (
              <Hint name="actions">
                Under the open page&apos;s name sit its verbs: open it in the admin console in a new
                tab, copy its console link, or pin it to your working set.
              </Hint>
            ),
          },
          {
            text: (
              <Hint name="recents">
                Jump back lists up to three things you opened last, leaving out the one on screen.
              </Hint>
            ),
          },
          {
            text: (
              <Hint name="panel">
                Panel holds two commands: open this guide, or replay the welcome.
              </Hint>
            ),
          },
        ]}
        outro="A rule has no page in the admin console, so on a rule the verbs are Pin alone. At the root of a section there is no page open, so there are no page verbs. Open the user guide brings this page up in a new tab, and Replay the welcome takes you to Home, where the greeting plays again."
      >
        <LaunchpadFrame floor={620} />
      </Scene>
    </div>

    <div className="guide-launchpad-scene" data-scene="search">
      <Scene
        title="Org Search"
        intro="The first letter you type swaps the launch view for search. From three characters on, rows from your org arrive grouped by kind. Type in this frame: the four rows are fixed, and the search keeps the panel's timing."
        legend={[
          {
            text: (
              <Hint name="heading">
                Each kind has its own heading, and the heading counts the rows that matched. When a
                source fills a whole page, the heading puts First before the number, because a full
                page is not a total.
              </Hint>
            ),
          },
          {
            text: (
              <Hint name="edge">
                The right edge of a row names its kind. The page on screen says Open now instead,
                and the page your Okta tab shows says On Okta tab.
              </Hint>
            ),
          },
          {
            text: (
              <Hint name="keys">
                The last line names the keys: arrows move the highlight, Enter opens the row, Esc
                closes. The caret stays in the field while the highlight moves.
              </Hint>
            ),
          },
        ]}
        outro="Search looks across groups, people, apps, rules and policies at once, and the two panel commands match on the same letters. Below three characters the org search waits, and the launchpad says how many it needs. Paste an Okta id and Enter looks it up directly. While a longer query runs, the rows you already have stay put, so the list never empties mid word."
      >
        <LaunchpadFrame query={SHOW_QUERY} floor={560} />
      </Scene>
    </div>
  </ChapterPage>
);

export default LaunchpadChapter;
